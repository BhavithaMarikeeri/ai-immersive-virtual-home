import { useMemo, useState } from 'react';
import SunCalc from 'suncalc';
import { buildTemplate } from '@aih/shared';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Sun, Moon } from 'lucide-react';
import { HouseView } from '@/three/HouseView';
import { GlassCard } from '@/components/ui';

export function InteractiveDemoStrip() {
  const [hour, setHour] = useState(16.5);
  const plan = useMemo(() => buildTemplate('1bhk'), []);

  const sunPos = useMemo(() => {
    const d = new Date('2026-06-21T00:00:00+05:30');
    d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0);
    const pos = SunCalc.getPosition(d, plan.location.lat, plan.location.lng);
    const r = 18;
    const alt = Math.max(-0.2, pos.altitude);
    return {
      x: r * Math.cos(alt) * Math.sin(pos.azimuth + Math.PI),
      y: Math.max(1.5, r * Math.sin(alt)),
      z: r * Math.cos(alt) * Math.cos(pos.azimuth + Math.PI),
      isNight: pos.altitude <= 0.04,
      altitudeDeg: Math.round((pos.altitude * 180) / Math.PI),
    };
  }, [hour, plan.location.lat, plan.location.lng]);

  const timeLabel = `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 >= 0.5 ? '30' : '00'}`;

  return (
    <GlassCard padding="none" className="overflow-hidden grid lg:grid-cols-12">
      <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-[0.2em] text-teal">Live Interactive Sun Strip</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-foam">Test Bengaluru daylight in real time</h2>
          <p className="text-sm text-mute">
            Drag the sun slider from dawn to night. Watch real astronomical solar angles shift shadows and automatically switch on interior warm lighting at dusk.
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-gold font-medium">
              {sunPos.isNight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              {timeLabel} IST
            </span>
            <span className="text-mute">Sun altitude: {sunPos.altitudeDeg}°</span>
          </div>
          <input
            type="range"
            min={5.5}
            max={21}
            step={0.5}
            value={hour}
            onChange={(e) => setHour(Number(e.target.value))}
            aria-label="Sun time of day"
            className="w-full accent-[#E8B86D]"
          />
          <div className="flex justify-between text-[11px] text-mute">
            <span>05:30 Dawn</span>
            <span>12:30 Noon</span>
            <span>18:30 Golden</span>
            <span>21:00 Night</span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 h-80 sm:h-96 relative bg-[#080e1a]">
        <Canvas shadows dpr={[1, 1.5]} camera={{ position: [12, 8, 12], fov: 45 }}>
          <color attach="background" args={[sunPos.isNight ? '#070b14' : '#132138']} />
          <ambientLight intensity={sunPos.isNight ? 0.25 : 0.55} />
          <directionalLight
            position={[sunPos.x, sunPos.y, sunPos.z]}
            intensity={sunPos.isNight ? 0.2 : 1.9}
            color={hour > 16.5 || hour < 7.5 ? '#ffbe76' : '#fff5e4'}
            castShadow
          />
          {sunPos.isNight && (
            <pointLight position={[plan.plot.width / 2, 2.4, plan.plot.depth / 2]} intensity={9} distance={14} color="#ffc978" />
          )}
          <group position={[-plan.plot.width / 2, 0, -plan.plot.depth / 2]}>
            <HouseView plan={plan} />
          </group>
          <OrbitControls enableZoom={false} autoRotate autoRotateSpeed={0.6} target={[0, 1.4, 0]} />
        </Canvas>
      </div>
    </GlassCard>
  );
}
