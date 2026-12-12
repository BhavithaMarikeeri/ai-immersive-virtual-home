import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Droplets, Sun } from 'lucide-react';
import {
  COST_RATES,
  estimateCost,
  estimateRainwater,
  estimateSolar,
  formatLakhCrore,
  type Grade,
  type PlanDocument,
} from '@aih/shared';
import { Badge, GlassCard, Input, Select } from '@/components/ui';

const COLORS = ['#E8B86D', '#2EE6D6', '#8FB7D6', '#E39B7A', '#A8C5A0', '#D4A5C8', '#F0D78C', '#C4B6A0', '#7ED0C8', '#ff8b7a'];

export function CostPanel({ plan, onUpdatePlan }: { plan: PlanDocument; onUpdatePlan: (next: PlanDocument) => void }) {
  const cost = useMemo(() => estimateCost(plan), [plan]);
  const solar = useMemo(() => estimateSolar(plan), [plan]);
  const rain = useMemo(() => estimateRainwater(plan), [plan]);
  const regions = useMemo(() => Array.from(new Set(COST_RATES.map((r) => r.region))), []);

  return (
    <div className="space-y-6">
      {/* Parameters & Budget Bar */}
      <GlassCard className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
        <Select
          label="Karnataka Region"
          value={plan.region}
          onChange={(e) => onUpdatePlan({ ...plan, region: e.target.value })}
        >
          {regions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </Select>
        <Select
          label="Construction Grade"
          value={plan.grade}
          onChange={(e) => onUpdatePlan({ ...plan, grade: e.target.value as Grade })}
        >
          <option value="basic">Basic</option>
          <option value="standard">Standard</option>
          <option value="premium">Premium</option>
          <option value="luxury">Luxury</option>
        </Select>
        <Input
          label="Target Budget (INR)"
          type="number"
          step={100000}
          min={500000}
          value={plan.budget}
          onChange={(e) => onUpdatePlan({ ...plan, budget: Number(e.target.value) })}
        />
        <div className="flex items-center justify-between glass rounded-xl px-4 py-2.5">
          <div>
            <p className="text-[11px] text-mute">Status</p>
            <p className={`text-sm font-semibold ${cost.overBudget ? 'text-[#ff8b7a]' : 'text-[#8ddeb6]'}`}>
              {cost.overBudget ? 'Over Budget' : 'Within Budget'}
            </p>
          </div>
          {cost.overBudget && <AlertTriangle className="w-5 h-5 text-[#ff8b7a]" />}
        </div>
      </GlassCard>

      {/* KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <GlassCard>
          <p className="text-xs text-mute">Total Project Cost</p>
          <p className="font-display text-2xl font-bold text-gold mt-1">{formatLakhCrore(cost.total)}</p>
          <p className="text-[11px] text-mute mt-1">₹{cost.ratePerSqft}/sq ft · {Math.round(cost.builtUpSqft)} sq ft</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Shell Construction</p>
          <p className="font-display text-2xl font-bold text-foam mt-1">{formatLakhCrore(cost.construction)}</p>
          <p className="text-[11px] text-mute mt-1">Incl. 5% contingency + 18% GST</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Interiors & Furniture</p>
          <p className="font-display text-2xl font-bold text-teal mt-1">{formatLakhCrore(cost.interior)}</p>
          <p className="text-[11px] text-mute mt-1">{plan.furniture.length} placed items</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Paint & Tiles</p>
          <p className="font-display text-2xl font-bold text-foam mt-1">{Math.ceil(cost.paintLitres)} L</p>
          <p className="text-[11px] text-mute mt-1">{cost.tileCount} tiles (incl. 10% waste)</p>
        </GlassCard>
        <GlassCard>
          <p className="text-xs text-mute">Solar & Rainwater</p>
          <p className="font-display text-lg font-bold text-[#8ddeb6] mt-1 flex items-center gap-1.5">
            <Sun className="w-4 h-4 text-gold" /> {solar.panels} panels ({solar.dailyKwh.toFixed(1)} kWh/d)
          </p>
          <p className="text-[11px] text-mute mt-1 flex items-center gap-1">
            <Droplets className="w-3 h-3 text-teal" /> {Math.round(rain.litres / 1000)}k L/yr rainwater
          </p>
        </GlassCard>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard className="lg:col-span-5 space-y-3">
          <h3 className="font-display font-semibold text-foam">Cost Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={cost.lines} dataKey="amount" nameKey="label" innerRadius={52} outerRadius={88} paddingAngle={2}>
                  {cost.lines.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number) => formatLakhCrore(v)}
                  contentStyle={{ background: '#101826', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-7 space-y-3">
          <h3 className="font-display font-semibold text-foam">Stage-Wise Cost Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cost.lines}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" stroke="#93a0b8" fontSize={10} />
                <YAxis stroke="#93a0b8" fontSize={10} tickFormatter={(v) => `₹${Math.round(v / 100000)}L`} />
                <Tooltip
                  formatter={(v: number) => formatLakhCrore(v)}
                  contentStyle={{ background: '#101826', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }}
                />
                <Bar dataKey="amount" fill="#2EE6D6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Save Money Tips + Detailed BOM Table */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard className="lg:col-span-5 space-y-3">
          <h3 className="font-display font-semibold text-gold">Smart Budget & Sustainability Tips</h3>
          <div className="space-y-2">
            {cost.saveTips.map((tip) => (
              <div key={tip} className="glass rounded-xl p-3 text-xs text-foam/90">{tip}</div>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-7 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-foam">Bill of Materials (BOM)</h3>
            <Badge tone="teal">{plan.furniture.length} interior items</Badge>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line text-mute uppercase">
              <tr>
                <th className="py-2">Item</th>
                <th className="py-2">Category</th>
                <th className="py-2 text-right">Estimate</th>
              </tr>
            </thead>
            <tbody>
              {cost.lines.map((line) => (
                <tr key={line.key} className="border-b border-line/40">
                  <td className="py-2 font-medium text-foam">{line.label}</td>
                  <td className="py-2 text-mute">Construction / Tax</td>
                  <td className="py-2 text-right text-gold font-medium">{formatLakhCrore(line.amount)}</td>
                </tr>
              ))}
              {plan.furniture.slice(0, 12).map((f) => (
                <tr key={f.id} className="border-b border-line/30">
                  <td className="py-1.5 text-foam">{f.name}</td>
                  <td className="py-1.5 text-mute">{f.category}</td>
                  <td className="py-1.5 text-right text-teal">{formatLakhCrore(f.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>
      </div>
    </div>
  );
}
