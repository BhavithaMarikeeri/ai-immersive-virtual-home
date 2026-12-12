import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { HouseView } from '@/three/HouseView';
import { usePlanStore } from '@/store/planStore';

export function WalkthroughPage() {
  const plan = usePlanStore((s) => s.plan);
  return (
    <div className="flex-1 min-h-[75vh] relative">
      <Canvas shadows camera={{ position: [plan.plot.width / 2, 1.65, plan.plot.depth / 2], fov: 65 }}>
        <color attach="background" args={['#070B14']} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[10, 15, 8]} intensity={1.2} castShadow />
        <HouseView plan={plan} />
        <OrbitControls />
      </Canvas>
    </div>
  );
}
