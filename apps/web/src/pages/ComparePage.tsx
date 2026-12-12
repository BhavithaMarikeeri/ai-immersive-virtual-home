import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts';
import toast from 'react-hot-toast';
import { Award, Check, Columns, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  STYLE_LIST,
  STYLE_PRESETS,
  analysePlan,
  analyseSun,
  buildTemplate,
  estimateCost,
  formatLakhCrore,
  generatePlan,
  templateInputs,
  type Facing,
  type Grade,
  type PlanDocument,
  type StyleName,
} from '@aih/shared';
import { Badge, Button, GlassCard, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { HouseView } from '@/three/HouseView';
import { usePlanStore } from '@/store/planStore';

interface Branch {
  id: 'A' | 'B' | 'C';
  label: string;
  plan: PlanDocument;
}

export function ComparePage() {
  const navigate = useNavigate();
  const mainPlan = usePlanStore((s) => s.plan);
  const setMainPlan = usePlanStore((s) => s.setPlan);

  const [branches, setBranches] = useState<Record<'A' | 'B' | 'C', Branch>>(() => ({
    A: { id: 'A', label: 'Scenario A (Current)', plan: mainPlan },
    B: {
      id: 'B',
      label: 'Scenario B (Vastu + Luxury)',
      plan: generatePlan({
        plotWidth: mainPlan.plot.width,
        plotDepth: mainPlan.plot.depth,
        floors: mainPlan.floors.length,
        bhk: Math.max(2, mainPlan.rooms.filter((r) => r.type === 'bedroom' && r.floor === 0).length),
        facing: 'E',
        vastu: true,
        budget: mainPlan.budget,
        style: 'luxury',
        grade: 'premium',
        region: mainPlan.region,
        name: `${mainPlan.name} · Option B`,
      }),
    },
    C: {
      id: 'C',
      label: 'Scenario C (Economy)',
      plan: { ...mainPlan, name: `${mainPlan.name} · Economy`, grade: 'basic', style: 'minimalist' },
    },
  }));

  const [leftKey, setLeftKey] = useState<'A' | 'B' | 'C'>('A');
  const [rightKey, setRightKey] = useState<'A' | 'B' | 'C'>('B');
  const [viewMode, setViewMode] = useState<'side' | 'swipe'>('side');
  const [swipePct, setSwipePct] = useState(50);
  const [winnerInfo, setWinnerInfo] = useState<{ winner: 'a' | 'b'; reason: string } | null>(null);
  const [picking, setPicking] = useState(false);

  const left = branches[leftKey];
  const right = branches[rightKey];

  const metricsA = useMemo(
    () => ({ cost: estimateCost(left.plan), sun: analyseSun(left.plan), analysis: analysePlan(left.plan, { vastu: left.plan.vastu }) }),
    [left.plan],
  );
  const metricsB = useMemo(
    () => ({ cost: estimateCost(right.plan), sun: analyseSun(right.plan), analysis: analysePlan(right.plan, { vastu: right.plan.vastu }) }),
    [right.plan],
  );

  const radarData = useMemo(
    () => [
      { metric: 'Space', A: metricsA.analysis.spaceEfficiency, B: metricsB.analysis.spaceEfficiency },
      { metric: 'Flow', A: metricsA.analysis.circulation, B: metricsB.analysis.circulation },
      { metric: 'Sunlight', A: metricsA.sun.score, B: metricsB.sun.score },
      { metric: 'Ventilation', A: metricsA.analysis.ventilation, B: metricsB.analysis.ventilation },
      { metric: 'Access', A: metricsA.analysis.accessibility, B: metricsB.analysis.accessibility },
      { metric: 'Privacy', A: metricsA.analysis.privacy, B: metricsB.analysis.privacy },
    ],
    [metricsA, metricsB],
  );

  function updateBranch(key: 'A' | 'B' | 'C', nextPlan: PlanDocument) {
    setBranches((prev) => ({ ...prev, [key]: { ...prev[key], plan: nextPlan } }));
    setWinnerInfo(null);
  }

  async function pickWinner() {
    setPicking(true);
    try {
      const res = await api<{ result: { winner: 'a' | 'b'; reason: string } }>('/api/v1/simulations/whatif', {
        method: 'POST',
        body: JSON.stringify({ a: left.plan, b: right.plan }),
      });
      setWinnerInfo(res.result);
    } catch {
      const scoreA = metricsA.analysis.spaceEfficiency + metricsA.sun.score + metricsA.analysis.accessibility;
      const scoreB = metricsB.analysis.spaceEfficiency + metricsB.sun.score + metricsB.analysis.accessibility;
      const winner = scoreA >= scoreB ? 'a' : 'b';
      setWinnerInfo({
        winner,
        reason: `${winner === 'a' ? left.label : right.label} balances daylight, circulation, and accessibility more effectively.`,
      });
    } finally {
      setPicking(false);
    }
  }

  function promote(planToPromote: PlanDocument, label: string) {
    setMainPlan(planToPromote);
    toast.success(`Promoted ${label} to main studio`);
    navigate('/viewer');
  }

  const deltaCost = metricsB.cost.total - metricsA.cost.total;

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">What-If Scenario Compare</h1>
          <p className="text-sm text-mute">Branch layouts, styles, and grades; compare 3D geometry, radar scores, and INR cost.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={viewMode === 'side' ? 'primary' : 'glass'} onClick={() => setViewMode('side')} icon={<Columns className="w-3.5 h-3.5" />}>
            Side-by-Side
          </Button>
          <Button size="sm" variant={viewMode === 'swipe' ? 'primary' : 'glass'} onClick={() => setViewMode('swipe')} icon={<SlidersHorizontal className="w-3.5 h-3.5" />}>
            Swipe Slider
          </Button>
          <Button size="sm" variant="secondary" loading={picking} onClick={() => void pickWinner()} icon={<Sparkles className="w-3.5 h-3.5" />}>
            Pick AI Winner
          </Button>
        </div>
      </div>

      {/* Scenario Selectors & Quick Mutators */}
      <div className="grid md:grid-cols-2 gap-4">
        {[
          { side: 'Left', key: leftKey, setKey: setLeftKey, branch: left, tone: 'gold' as const },
          { side: 'Right', key: rightKey, setKey: setRightKey, branch: right, tone: 'teal' as const },
        ].map((slot) => (
          <GlassCard key={slot.side} padding="sm" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Badge tone={slot.tone}>{slot.side} Viewport</Badge>
              <Select value={slot.key} onChange={(e) => slot.setKey(e.target.value as 'A' | 'B' | 'C')} className="w-52">
                <option value="A">{branches.A.label}</option>
                <option value="B">{branches.B.label}</option>
                <option value="C">{branches.C.label}</option>
              </Select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Select
                label="Grade"
                value={slot.branch.plan.grade}
                onChange={(e) => updateBranch(slot.key, { ...slot.branch.plan, grade: e.target.value as Grade })}
              >
                <option value="basic">Basic</option>
                <option value="standard">Standard</option>
                <option value="premium">Premium</option>
                <option value="luxury">Luxury</option>
              </Select>
              <Select
                label="Style"
                value={slot.branch.plan.style}
                onChange={(e) => {
                  const st = e.target.value as StyleName;
                  const preset = STYLE_PRESETS[st];
                  updateBranch(slot.key, {
                    ...slot.branch.plan,
                    style: st,
                    rooms: slot.branch.plan.rooms.map((r) => ({ ...r, materials: { ...r.materials, wall: preset.wall } })),
                  });
                }}
              >
                {STYLE_LIST.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
              <Select
                label="Facing"
                value={slot.branch.plan.facing}
                onChange={(e) => updateBranch(slot.key, { ...slot.branch.plan, facing: e.target.value as Facing })}
              >
                <option value="N">North</option>
                <option value="E">East</option>
                <option value="S">South</option>
                <option value="W">West</option>
              </Select>
              <Select
                label="Template"
                value=""
                onChange={(e) => {
                  if (e.target.value) updateBranch(slot.key, buildTemplate(e.target.value));
                }}
              >
                <option value="">Load template...</option>
                {templateInputs().map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </div>
          </GlassCard>
        ))}
      </div>

      {winnerInfo && (
        <GlassCard className="border-[#E8B86D]/50 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E8B86D]/20 text-gold flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-gold font-semibold">
                Recommended Winner: {winnerInfo.winner === 'a' ? left.label : right.label}
              </p>
              <p className="text-sm text-foam mt-0.5">{winnerInfo.reason}</p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => promote(winnerInfo.winner === 'a' ? left.plan : right.plan, winnerInfo.winner === 'a' ? left.label : right.label)}
            icon={<Check className="w-3.5 h-3.5" />}
          >
            Promote Winner to Main
          </Button>
        </GlassCard>
      )}

      {/* 3D Side-by-Side OR Swipe-Slider Comparison */}
      {viewMode === 'side' ? (
        <div className="grid md:grid-cols-2 gap-4">
          {[
            { label: left.label, plan: left.plan, m: metricsA },
            { label: right.label, plan: right.plan, m: metricsB },
          ].map((item) => (
            <GlassCard key={item.label} padding="none" className="overflow-hidden">
              <div className="px-4 py-2.5 border-b border-line flex items-center justify-between text-xs">
                <span className="font-semibold text-foam">{item.label}</span>
                <span className="text-gold font-bold">{formatLakhCrore(item.m.cost.total)}</span>
              </div>
              <div className="h-72 bg-[#070b14]">
                <Canvas shadows dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
                  <ambientLight intensity={0.6} />
                  <directionalLight position={[14, 18, 10]} intensity={1.5} castShadow />
                  <HouseView plan={item.plan} />
                  <OrbitControls target={[item.plan.plot.width / 2, 1.2, item.plan.plot.depth / 2]} />
                </Canvas>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <GlassCard padding="none" className="relative h-80 overflow-hidden bg-[#070b14]">
          <div className="absolute inset-0">
            <Canvas shadows dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
              <ambientLight intensity={0.6} />
              <directionalLight position={[14, 18, 10]} intensity={1.5} />
              <HouseView plan={right.plan} />
              <OrbitControls target={[right.plan.plot.width / 2, 1.2, right.plan.plot.depth / 2]} />
            </Canvas>
          </div>
          <div className="absolute inset-0 pointer-events-none" style={{ clipPath: `inset(0 ${100 - swipePct}% 0 0)` }}>
            <Canvas shadows dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
              <ambientLight intensity={0.6} />
              <directionalLight position={[14, 18, 10]} intensity={1.5} />
              <HouseView plan={left.plan} />
            </Canvas>
          </div>
          <div className="absolute inset-y-0 w-0.5 bg-[#E8B86D] pointer-events-none" style={{ left: `${swipePct}%` }} />
          <div className="absolute bottom-3 inset-x-6 z-20 flex items-center gap-3">
            <span className="text-xs text-gold font-semibold">{left.id}</span>
            <input type="range" min={5} max={95} value={swipePct} onChange={(e) => setSwipePct(Number(e.target.value))} className="flex-1 accent-[#E8B86D]" />
            <span className="text-xs text-teal font-semibold">{right.id}</span>
          </div>
        </GlassCard>
      )}

      {/* Radar Chart + Diff Table */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard className="lg:col-span-5 space-y-2">
          <h2 className="font-display font-semibold text-foam">Performance Radar ({left.id} vs {right.id})</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.14)" />
                <PolarAngleAxis dataKey="metric" stroke="#93a0b8" fontSize={11} />
                <PolarRadiusAxis domain={[0, 100]} stroke="rgba(255,255,255,0.15)" fontSize={9} />
                <Radar name={left.id} dataKey="A" stroke="#E8B86D" fill="#E8B86D" fillOpacity={0.28} />
                <Radar name={right.id} dataKey="B" stroke="#2EE6D6" fill="#2EE6D6" fillOpacity={0.24} />
                <Tooltip contentStyle={{ background: '#101826', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-7 space-y-4 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-foam">Metric Diff Table</h2>
            <Badge tone={deltaCost > 0 ? 'danger' : 'ok'}>
              Cost Diff: {deltaCost >= 0 ? '+' : '-'}{formatLakhCrore(Math.abs(deltaCost))}
            </Badge>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line text-mute uppercase">
              <tr>
                <th className="py-2">Metric</th>
                <th className="py-2 text-gold">{left.label}</th>
                <th className="py-2 text-teal">{right.label}</th>
              </tr>
            </thead>
            <tbody>
              {[
                { label: 'Total Cost', a: formatLakhCrore(metricsA.cost.total), b: formatLakhCrore(metricsB.cost.total) },
                { label: 'Built-up Area', a: `${Math.round(metricsA.cost.builtUpSqft)} sq ft`, b: `${Math.round(metricsB.cost.builtUpSqft)} sq ft` },
                { label: 'Space Efficiency', a: `${metricsA.analysis.spaceEfficiency}%`, b: `${metricsB.analysis.spaceEfficiency}%` },
                { label: 'Daylight Score', a: `${metricsA.sun.score}/100`, b: `${metricsB.sun.score}/100` },
                { label: 'Accessibility', a: `${metricsA.analysis.accessibility}/100`, b: `${metricsB.analysis.accessibility}/100` },
                { label: 'Ventilation', a: `${metricsA.analysis.ventilation}/100`, b: `${metricsB.analysis.ventilation}/100` },
              ].map((row) => (
                <tr key={row.label} className="border-b border-line/40">
                  <td className="py-2.5 text-foam font-medium">{row.label}</td>
                  <td className="py-2.5 text-gold">{row.a}</td>
                  <td className="py-2.5 text-teal">{row.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex gap-2">
            <Button size="sm" variant="glass" onClick={() => promote(left.plan, left.label)}>
              Promote {left.id}
            </Button>
            <Button size="sm" variant="glass" onClick={() => promote(right.plan, right.label)}>
              Promote {right.id}
            </Button>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
