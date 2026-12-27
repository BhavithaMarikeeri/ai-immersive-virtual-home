import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Sparkles } from 'lucide-react';
import { MAX_FLOORS, generatePlan, parseHousePrompt, STYLE_PRESETS, type Facing, type Grade, type PlanDocument, type StyleName } from '@aih/shared';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';

export function AiPlanModal({
  open,
  onClose,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  onApply: (plan: PlanDocument) => void;
}) {
  const [plotWidth, setPlotWidth] = useState(10);
  const [plotDepth, setPlotDepth] = useState(12);
  const [floors, setFloors] = useState(1);
  const [bhk, setBhk] = useState(2);
  const [facing, setFacing] = useState<Facing>('E');
  const [vastu, setVastu] = useState(true);
  const [style, setStyle] = useState<StyleName>('modern');
  const [grade, setGrade] = useState<Grade>('standard');
  const [budget, setBudget] = useState(7500000);
  const [prompt, setPrompt] = useState('3 BHK east-facing Vastu house on a 40 x 60 ft plot, two floors, modern style');
  const [busy, setBusy] = useState(false);

  async function onPrompt(e: FormEvent) {
    e.preventDefault();
    const text = prompt.trim();
    if (text.length < 6) {
      toast.error('Describe the house in at least a few words.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ plan: PlanDocument; source: string; explanation: string }>('/api/v1/ai/generate-from-prompt', {
        method: 'POST',
        body: JSON.stringify({ prompt: text }),
      });
      onApply(res.plan);
      toast.success(res.explanation || `Generated (${res.source === 'groq' ? 'Groq AI' : 'Rule Engine'})`);
      onClose();
    } catch {
      const parsed = parseHousePrompt(text);
      onApply(generatePlan(parsed.input));
      toast.success(parsed.explanation);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const input = { plotWidth, plotDepth, floors, bhk, facing, vastu, budget, style, grade, region: 'Bengaluru' };
    try {
      const res = await api<{ plan: PlanDocument; source: string }>('/api/v1/ai/generate-plan', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      onApply(res.plan);
      toast.success(`Generated (${res.source === 'groq' ? 'Groq AI' : 'Rule Engine'})`);
      onClose();
    } catch {
      const fallback = generatePlan(input);
      onApply(fallback);
      toast.success('Generated via offline rule engine');
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="AI Floor Plan Generator">
      <form onSubmit={onPrompt} className="space-y-3">
        <Textarea
          label="Describe the house"
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="3 BHK east-facing Vastu home, 40 x 60 ft, two floors"
        />
        <Button type="submit" variant="primary" className="w-full" loading={busy} icon={<Sparkles className="w-4 h-4" />}>
          Generate from description
        </Button>
      </form>
      <div className="my-4 h-px bg-white/10" />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="Plot Width (m)" type="number" min={5} max={40} step={0.5} value={plotWidth} onChange={(e) => setPlotWidth(Number(e.target.value))} />
          <Input label="Plot Depth (m)" type="number" min={5} max={40} step={0.5} value={plotDepth} onChange={(e) => setPlotDepth(Number(e.target.value))} />
          <Select label="BHK" value={bhk} onChange={(e) => setBhk(Number(e.target.value))}>
            <option value={0}>Studio</option>
            <option value={1}>1 BHK</option>
            <option value={2}>2 BHK</option>
            <option value={3}>3 BHK</option>
            <option value={4}>4 BHK</option>
          </Select>
          <Select label="Floors" value={floors} onChange={(e) => setFloors(Number(e.target.value))}>
            {Array.from({ length: Math.min(MAX_FLOORS, 6) }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i === 0 ? '1 (Ground)' : i === 1 ? '2 (Duplex)' : `${i + 1} Floors`}
              </option>
            ))}
          </Select>
          <Select label="Facing" value={facing} onChange={(e) => setFacing(e.target.value as Facing)}>
            <option value="N">North</option>
            <option value="E">East</option>
            <option value="S">South</option>
            <option value="W">West</option>
          </Select>
          <Select label="Style" value={style} onChange={(e) => setStyle(e.target.value as StyleName)}>
            {Object.keys(STYLE_PRESETS).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
          <Select label="Finish Grade" value={grade} onChange={(e) => setGrade(e.target.value as Grade)}>
            <option value="basic">Basic</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
            <option value="luxury">Luxury</option>
          </Select>
          <Input label="Budget (INR)" type="number" step={100000} min={1000000} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
        </div>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={vastu} onChange={(e) => setVastu(e.target.checked)} className="accent-[#E8B86D]" />
          <span>Enable Vastu-compliant zone orientation</span>
        </label>

        <Button type="submit" variant="primary" className="w-full" loading={busy} icon={<Sparkles className="w-4 h-4" />}>
          Generate Validated Floor Plan
        </Button>
      </form>
    </Modal>
  );
}
