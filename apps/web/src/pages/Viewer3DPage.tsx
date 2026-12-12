import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { HouseView } from '@/three/HouseView';
import { usePlanStore } from '@/store/planStore';

export function Viewer3DPage() {
  const plan = usePlanStore((s) => s.plan);
  return (
    <div className="flex-1 min-h-[75vh] relative">
      <Canvas shadows camera={{ position: [14, 10, 14], fov: 45 }}>
        <color attach="background" args={['#070B14']} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[12, 18, 10]} intensity={1.4} castShadow />
        <HouseView plan={plan} />
        <OrbitControls target={[plan.plot.width / 2, 1.5, plan.plot.depth / 2]} />
      </Canvas>
    </div>
  );
}
