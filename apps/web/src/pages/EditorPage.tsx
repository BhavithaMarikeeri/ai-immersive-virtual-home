import { useNavigate } from 'react-router-dom';
import { Button, GlassCard } from '@/components/ui';
import { usePlanStore } from '@/store/planStore';

export function EditorPage() {
  const navigate = useNavigate();
  const plan = usePlanStore((s) => s.plan);
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold text-foam">2D Floor Plan Editor · {plan.name}</h1>
        <Button variant="primary" onClick={() => navigate('/viewer')}>
          Generate 3D
        </Button>
      </div>
      <GlassCard>
        <p className="text-sm text-mute">{plan.rooms.length} rooms loaded ({plan.plot.width}m × {plan.plot.depth}m).</p>
      </GlassCard>
    </div>
  );
}
