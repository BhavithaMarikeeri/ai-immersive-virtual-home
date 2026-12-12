import { useNavigate } from 'react-router-dom';
import { buildTemplate } from '@aih/shared';
import { Button, GlassCard } from '@/components/ui';
import { usePlanStore } from '@/store/planStore';

export function DashboardPage() {
  const navigate = useNavigate();
  const loadPlan = usePlanStore((s) => s.loadPlan);
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold text-foam">Projects Dashboard</h1>
        <Button
          variant="primary"
          onClick={() => {
            loadPlan(buildTemplate('2bhk'));
            navigate('/editor');
          }}
        >
          New from 2BHK Template
        </Button>
      </div>
      <GlassCard>
        <p className="text-sm text-mute">Studio ready. Full project grid, thumbnails, versions, and share links load here.</p>
      </GlassCard>
    </div>
  );
}
