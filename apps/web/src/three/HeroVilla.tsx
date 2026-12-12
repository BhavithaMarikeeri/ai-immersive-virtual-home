import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { AdaptiveDpr, Float, PerformanceMonitor, Sparkles } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { buildTemplate } from '@aih/shared';
import { HouseView } from './HouseView';

interface HeroVillaProps {
  scrollProgress: number;
  introProgress: number;
  introDone: boolean;
  graphics: 'low' | 'medium' | 'high';
  onDowngrade: () => void;
}

function WaterPond({ position }: { position: [number, number, number] }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#0c3b4a') },
      uShallow: { value: new THREE.Color('#2ee6d6') },
    }),
    [],
  );

  useFrame(({ clock }) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = clock.getElapsedTime();
  });

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[3.4, 48]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        transparent
        vertexShader={`
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vUv = uv;
            vec3 pos = position;
            pos.z += sin(pos.x * 4.0 + uTime * 2.0) * 0.025 + cos(pos.y * 3.5 + uTime * 1.6) * 0.02;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 vUv;
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uShallow;
          void main() {
            float wave = sin(vUv.x * 24.0 + uTime * 2.2) * cos(vUv.y * 24.0 - uTime * 1.7);
            float rim = length(vUv - 0.5) * 2.0;
            vec3 col = mix(uDeep, uShallow, 0.25 + 0.12 * wave + 0.15 * rim);
            gl_FragColor = vec4(col, 0.86);
          }
        `}
      />
    </mesh>
  );
}

function SwayingTree({ position, scale = 1, seed = 0 }: { position: [number, number, number]; scale?: number; seed?: number }) {
  const crownRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!crownRef.current) return;
    const t = clock.getElapsedTime() + seed;
    crownRef.current.rotation.z = Math.sin(t * 1.3) * 0.04;
    crownRef.current.rotation.x = Math.cos(t * 0.9) * 0.03;
  });

  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 1.1, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 2.2, 8]} />
        <meshStandardMaterial color="#5c422c" roughness={0.9} />
      </mesh>
      <group ref={crownRef} position={[0, 2.5, 0]}>
        <mesh castShadow>
          <dodecahedronGeometry args={[1.05, 1]} />
          <meshStandardMaterial color="#2a6041" roughness={0.82} />
        </mesh>
        <mesh position={[0.55, 0.45, 0.2]} castShadow>
          <dodecahedronGeometry args={[0.7, 1]} />
          <meshStandardMaterial color="#387a52" roughness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

function DriftingClouds() {
  const groupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (groupRef.current) groupRef.current.rotation.y = clock.getElapsedTime() * 0.018;
  });
  const clouds = useMemo(
    () => [
      { pos: [-18, 12, -16] as [number, number, number], s: 2.2 },
      { pos: [16, 14, -20] as [number, number, number], s: 2.8 },
      { pos: [20, 11, 14] as [number, number, number], s: 2.1 },
      { pos: [-16, 13, 18] as [number, number, number], s: 2.5 },
    ],
    [],
  );
  return (
    <group ref={groupRef}>
      {clouds.map((c, idx) => (
        <Float key={idx} speed={0.7} floatIntensity={0.6}>
          <group position={c.pos} scale={c.s}>
            <mesh>
              <sphereGeometry args={[1.2, 10, 10]} />
              <meshStandardMaterial color="#e8eef9" transparent opacity={0.22} roughness={1} />
            </mesh>
            <mesh position={[1.1, -0.2, 0.2]}>
              <sphereGeometry args={[0.9, 10, 10]} />
              <meshStandardMaterial color="#e8b86d" transparent opacity={0.18} roughness={1} />
            </mesh>
          </group>
        </Float>
      ))}
    </group>
  );
}

export function HeroVilla({ scrollProgress, introProgress, introDone, graphics, onDowngrade }: HeroVillaProps) {
  const duplex = useMemo(() => buildTemplate('duplex'), []);
  const rigRef = useRef<THREE.Group>(null);
  const sunRef = useRef<THREE.DirectionalLight>(null);

  const cx = duplex.plot.width / 2;
  const cz = duplex.plot.depth / 2;

  // Scroll chapters: explode floors between 0.2..0.55, cutaway between 0.3..0.65, dusk/night > 0.55
  const explode = scrollProgress > 0.18 && scrollProgress < 0.72 ? Math.sin(((scrollProgress - 0.18) / 0.54) * Math.PI) * 0.9 : 0;
  const cut = scrollProgress > 0.28 && scrollProgress < 0.68 ? 5.8 - Math.sin(((scrollProgress - 0.28) / 0.4) * Math.PI) * 3.1 : 99;
  const duskMix = introDone ? Math.min(1, Math.max(0.25, scrollProgress * 1.15)) : 0.2 + introProgress * 0.35;

  useFrame(({ camera, pointer, clock }) => {
    const t = clock.getElapsedTime();
    if (!introDone) {
      // 360-degree opening orbit + dolly-in
      const angle = introProgress * Math.PI * 2 + 0.4;
      const radius = 29 - introProgress * 11;
      const height = 14 - introProgress * 6.5;
      camera.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
      camera.lookAt(0, 2.2, 0);
    } else {
      const targetRadius = 18 - scrollProgress * 4.5;
      const baseAngle = t * 0.1 + scrollProgress * Math.PI * 1.4;
      const px = pointer.x * 1.2;
      const py = pointer.y * 0.8;
      const desired = new THREE.Vector3(
        Math.cos(baseAngle) * targetRadius + px,
        7.5 - scrollProgress * 2.2 + py,
        Math.sin(baseAngle) * targetRadius,
      );
      camera.position.lerp(desired, 0.06);
      camera.lookAt(0, 2.1 - scrollProgress * 0.4, 0);
    }

    if (sunRef.current) {
      sunRef.current.intensity = THREE.MathUtils.lerp(2.2, 0.45, duskMix);
      sunRef.current.position.set(16 - duskMix * 24, 14 - duskMix * 8, 12);
    }
  });

  const windowGlow = THREE.MathUtils.lerp(0.6, 2.4, duskMix);

  return (
    <>
      <AdaptiveDpr pixelated />
      <PerformanceMonitor onDecline={onDowngrade} />
      <color attach="background" args={[duskMix > 0.65 ? '#060913' : '#0b1324']} />
      <fog attach="fog" args={[duskMix > 0.65 ? '#060913' : '#0d1629', 24, 64]} />

      <ambientLight intensity={THREE.MathUtils.lerp(0.55, 0.25, duskMix)} color="#b8c9e8" />
      <hemisphereLight args={['#ffd79c', '#182436', THREE.MathUtils.lerp(0.6, 0.22, duskMix)]} />
      <directionalLight
        ref={sunRef}
        position={[14, 14, 10]}
        intensity={2}
        color="#ffcf8a"
        castShadow={graphics !== 'low'}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      {/* Warm interior glow lights illuminating windows at dusk/night */}
      <pointLight position={[0, 1.8, 0]} intensity={windowGlow * 3} distance={14} color="#ffb963" />
      <pointLight position={[2, 4.6, -1]} intensity={windowGlow * 2.4} distance={12} color="#ffcf88" />

      <DriftingClouds />
      {graphics !== 'low' && <Sparkles count={80} scale={[22, 9, 22]} size={2.2} speed={0.35} color="#E8B86D" />}

      <group ref={rigRef}>
        {/* Floating circular terrain island */}
        <mesh position={[0, -0.55, 0]} receiveShadow>
          <cylinderGeometry args={[12.5, 10.2, 1.0, 56]} />
          <meshStandardMaterial color="#183024" roughness={0.95} />
        </mesh>
        <mesh position={[0, -1.25, 0]}>
          <coneGeometry args={[10.2, 2.2, 32]} />
          <meshStandardMaterial color="#121c2c" roughness={0.92} />
        </mesh>

        {/* Illuminated perimeter ring */}
        <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[12.1, 12.4, 64]} />
          <meshStandardMaterial color="#2EE6D6" emissive="#2EE6D6" emissiveIntensity={0.6} />
        </mesh>

        {/* Animated water pond */}
        <WaterPond position={[-7.2, 0.02, 5.2]} />

        {/* Swaying trees */}
        <SwayingTree position={[-8.8, 0, -4.5]} scale={1.05} seed={0.4} />
        <SwayingTree position={[8.6, 0, -5.2]} scale={0.9} seed={1.9} />
        <SwayingTree position={[8.2, 0, 6.2]} scale={1.15} seed={3.1} />

        {/* Centered Villa */}
        <group position={[-cx, 0.02, -cz]}>
          <HouseView plan={duplex} cut={cut} explode={explode} />
        </group>
      </group>

      {graphics === 'high' && (
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.45} luminanceThreshold={0.75} mipmapBlur />
        </EffectComposer>
      )}
    </>
  );
}
