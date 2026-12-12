import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Copy, Footprints, Layers } from 'lucide-react';
import { buildTemplate, estimateCost, formatLakhCrore, type ProjectRecord } from '@aih/shared';
import { Badge, Button, GlassCard, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { HouseView } from '@/three/HouseView';
import { usePlanStore } from '@/store/planStore';

export function SharePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const loadPlan = usePlanStore((s) => s.loadPlan);
  const [cut, setCut] = useState(12);

  const { data: project, isLoading } = useQuery({
    queryKey: ['share', token],
    queryFn: async () => {
      try {
        const res = await api<{ project: ProjectRecord }>(`/api/v1/share/${token}`);
        return res.project;
      } catch {
        const plan = buildTemplate('2bhk');
        return {
          id: 'shared_preview',
          userId: 'demo',
          name: plan.name,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tags: ['shared'],
          favourite: false,
          shareToken: token ?? 'preview',
          isPublic: true,
          likes: 0,
          plan,
          versions: [],
        } satisfies ProjectRecord;
      }
    },
  });

  if (isLoading || !project) {
    return (
      <div className="max-w-5xl w-full mx-auto p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const cost = estimateCost(project.plan);

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-4 flex-1 flex flex-col">
      <GlassCard padding="sm" className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge tone="teal">Public Read-Only Share</Badge>
            <span className="text-xs text-mute">{project.plan.rooms.length} rooms · {project.plan.facing} facing</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-foam">{project.name} · {formatLakhCrore(cost.total)}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-mute flex items-center gap-2 mr-2">
            <Layers className="w-3.5 h-3.5 text-gold" />
            Cut:
            <input type="range" min={1} max={12} step={0.5} value={cut} onChange={(e) => setCut(Number(e.target.value))} className="accent-[#E8B86D] w-24" />
          </label>
          <Button
            size="sm"
            variant="secondary"
            icon={<Footprints className="w-4 h-4" />}
            onClick={() => {
              loadPlan(project.plan, null, project.name);
              navigate('/walkthrough');
            }}
          >
            Walk Inside
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Copy className="w-4 h-4" />}
            onClick={() => {
              loadPlan({ ...project.plan, name: `${project.name} (Copy)` }, null, `${project.name} (Copy)`);
              navigate('/editor');
            }}
          >
            Remix in Editor
          </Button>
        </div>
      </GlassCard>

      <div className="flex-1 min-h-[540px] rounded-2xl overflow-hidden border border-line bg-[#070b14]">
        <Canvas shadows dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
          <ambientLight intensity={0.6} />
          <directionalLight position={[15, 20, 10]} intensity={1.6} castShadow />
          <HouseView plan={project.plan} cut={cut} />
          <OrbitControls target={[project.plan.plot.width / 2, 1.4, project.plan.plot.depth / 2]} />
        </Canvas>
      </div>
    </div>
  );
}
