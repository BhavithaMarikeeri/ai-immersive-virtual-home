import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { Button, GlassCard } from '@/components/ui';

const ROWS = [
  { tool: 'AI Future Home', spatial: true, sun: true, cost: true, walk: true, note: 'Instant 2D→3D, sunlight, INR BOM, browser VR walkthrough' },
  { tool: 'AutoCAD', spatial: false, sun: false, cost: false, walk: false, note: 'Steep CAD learning curve; no live interior cost or walkthrough' },
  { tool: 'Planner 5D / Homestyler', spatial: true, sun: false, cost: false, walk: false, note: 'Manual drafting with simplistic lighting and no Indian BOM' },
  { tool: 'SketchUp / 3ds Max', spatial: true, sun: false, cost: false, walk: false, note: 'Heavy desktop installs, slow rendering, no AI layout analysis' },
  { tool: 'Interior AI / RoomGPT', spatial: false, sun: false, cost: false, walk: false, note: 'Static 2D images with distorted geometry and no measurements' },
  { tool: 'Revit', spatial: true, sun: true, cost: false, walk: false, note: 'Enterprise BIM compliance-focused; not consumer-friendly' },
];

export function AboutPage() {
  const { t } = useTranslation();
  return (
    <div className="max-w-5xl mx-auto p-6 py-12 space-y-8">
      <div className="space-y-3">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">Why AI Future Home</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-foam">{t('about.title')}</h1>
        <p className="text-mute max-w-3xl">{t('about.body')}</p>
      </div>

      <GlassCard padding="none" className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase text-mute">
            <tr>
              <th className="p-4">Platform</th>
              <th className="p-4">True 3D</th>
              <th className="p-4">Sun Study</th>
              <th className="p-4">Live INR Cost</th>
              <th className="p-4">Browser Walkthrough</th>
              <th className="p-4">Summary</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r, i) => (
              <tr key={r.tool} className={`border-b border-line/50 last:border-0 ${i === 0 ? 'bg-[#E8B86D]/10' : ''}`}>
                <td className="p-4 font-semibold text-foam">{r.tool}</td>
                <td className="p-4">{r.spatial ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                <td className="p-4">{r.sun ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                <td className="p-4">{r.cost ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                <td className="p-4">{r.walk ? <Check className="w-4 h-4 text-[#8ddeb6]" /> : <X className="w-4 h-4 text-[#ff8b7a]" />}</td>
                <td className="p-4 text-xs text-mute">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassCard>

      <div className="flex gap-3">
        <Link to="/editor">
          <Button variant="primary">Launch 2D Studio</Button>
        </Link>
        <Link to="/walkthrough">
          <Button variant="secondary">Walk Demo Home</Button>
        </Link>
      </div>
    </div>
  );
}
