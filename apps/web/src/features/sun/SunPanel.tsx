import { useEffect, useMemo, useRef, useState } from 'react';
import SunCalc from 'suncalc';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Compass, CloudRain, Lightbulb, Pause, Play, Sun } from 'lucide-react';
import { analyseSun, sunVector, type PlanDocument } from '@aih/shared';
import { Badge, Button, GlassCard, Input } from '@/components/ui';
import { HouseView } from '@/three/HouseView';

// Fix default Leaflet marker icons when bundled with Vite
const markerIcon = new L.DivIcon({
  className: '',
  html: '<div style="width:16px;height:16px;border-radius:99px;background:#E8B86D;border:2px solid #070B14;box-shadow:0 0 10px #E8B86D"></div>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

const CITIES = [
  { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Mysuru', lat: 12.2958, lng: 76.6394 },
  { name: 'Mangaluru', lat: 12.9141, lng: 74.856 },
  { name: 'Hubballi', lat: 15.3647, lng: 75.124 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'Delhi', lat: 28.6139, lng: 77.209 },
];

function MapClick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(4)), Number(e.latlng.lng.toFixed(4)));
    },
  });
  return null;
}

function RainParticles({ active, width, depth }: { active: boolean; width: number; depth: number }) {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      arr[i * 3] = ((i * 73) % 100) / 100 * (width + 8) - 4;
      arr[i * 3 + 1] = ((i * 37) % 100) / 100 * 10;
      arr[i * 3 + 2] = ((i * 97) % 100) / 100 * (depth + 8) - 4;
    }
    return arr;
  }, [width, depth]);

  useFrame((_, dt) => {
    if (!active || !ref.current) return;
    const pos = ref.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 11;
      if (y < 0) y = 10;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={900} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.07} color="#7ed8f6" transparent opacity={0.7} />
    </points>
  );
}

export function SunPanel({ plan, onUpdatePlan }: { plan: PlanDocument; onUpdatePlan: (next: PlanDocument) => void }) {
  const [hour, setHour] = useState(10.5);
  const [dateStr, setDateStr] = useState('2026-06-21');
  const [playing, setPlaying] = useState(false);
  const [rain, setRain] = useState(false);
  const [forceLamps, setForceLamps] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setHour((h) => (h >= 21 ? 5.5 : Number((h + 0.25).toFixed(2))));
    }, 180);
    return () => window.clearInterval(id);
  }, [playing]);

  const activeDate = useMemo(() => {
    const d = new Date(`${dateStr}T00:00:00`);
    d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0);
    return d;
  }, [dateStr, hour]);

  const sunReport = useMemo(() => analyseSun(plan, activeDate), [plan, activeDate]);

  const solar = useMemo(() => {
    const pos = SunCalc.getPosition(activeDate, plan.location.lat, plan.location.lng);
    const v = sunVector(pos.azimuth, pos.altitude);
    const r = 22;
    return {
      pos: [v.x * r, Math.max(1.5, v.y * r), v.z * r] as [number, number, number],
      altDeg: Math.round((pos.altitude * 180) / Math.PI),
      azDeg: Math.round(((pos.azimuth * 180) / Math.PI + 180) % 360),
      isNight: pos.altitude <= 0.04,
    };
  }, [activeDate, plan.location.lat, plan.location.lng]);

  const timeLabel = `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 >= 0.5 ? '30' : '00'}`;
  const lampsOn = forceLamps || solar.isNight;

  return (
    <div className="space-y-6">
      {/* Top 3D Sun Preview + Controls */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard padding="none" className="lg:col-span-7 overflow-hidden min-h-[380px] relative bg-[#070b14]">
          <Canvas shadows dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
            <color attach="background" args={[rain ? '#131d2b' : solar.isNight ? '#060a14' : '#7eb0d8']} />
            <ambientLight intensity={solar.isNight ? 0.24 : rain ? 0.42 : 0.6} />
            <directionalLight
              position={solar.pos}
              intensity={solar.isNight ? 0.2 : rain ? 0.7 : 1.9}
              color={hour > 16.5 || hour < 7.5 ? '#ffbc75' : '#fff7ea'}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
            />
            <group position={[plan.plot.width / 2, 0, plan.plot.depth / 2]} rotation={[0, (plan.location.northAngle * Math.PI) / 180, 0]}>
              <group position={[-plan.plot.width / 2, 0, -plan.plot.depth / 2]}>
                <HouseView plan={plan} lampsOn={lampsOn} />
              </group>
            </group>
            <RainParticles active={rain} width={plan.plot.width} depth={plan.plot.depth} />
            <OrbitControls target={[plan.plot.width / 2, 1.5, plan.plot.depth / 2]} />
          </Canvas>
          <div className="absolute top-3 left-3 flex flex-wrap gap-2">
            <Badge tone="gold">
              <Sun className="w-3 h-3" /> {timeLabel} · Alt {solar.altDeg}° · Az {solar.azDeg}°
            </Badge>
            <Badge tone="teal">Daylight Score: {sunReport.score}/100</Badge>
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-foam">Solar & Weather Controls</h2>
            <div className="flex gap-1.5">
              <Button size="sm" variant={playing ? 'secondary' : 'primary'} onClick={() => setPlaying((p) => !p)} icon={playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}>
                {playing ? 'Pause' : 'Play Day'}
              </Button>
              <Button size="sm" variant={rain ? 'secondary' : 'glass'} onClick={() => setRain((r) => !r)} icon={<CloudRain className="w-3.5 h-3.5" />}>
                Monsoon
              </Button>
            </div>
          </div>

          <label className="block text-xs text-mute space-y-1">
            <span>Time of day: <strong className="text-gold">{timeLabel}</strong></span>
            <input type="range" min={5} max={21.5} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="w-full accent-[#E8B86D]" />
          </label>

          <div className="grid grid-cols-2 gap-3 items-end">
            <Input label="Date" type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
            <div className="flex gap-1">
              <Button size="sm" variant="glass" onClick={() => setDateStr('2026-06-21')}>Jun 21</Button>
              <Button size="sm" variant="glass" onClick={() => setDateStr('2026-12-21')}>Dec 21</Button>
            </div>
          </div>

          <label className="block text-xs text-mute space-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-teal" /> Plot North Angle: <strong className="text-teal">{plan.location.northAngle}°</strong>
            </span>
            <input
              type="range"
              min={0}
              max={355}
              step={5}
              value={plan.location.northAngle}
              onChange={(e) => onUpdatePlan({ ...plan, location: { ...plan.location, northAngle: Number(e.target.value) } })}
              className="w-full accent-[#2EE6D6]"
            />
          </label>

          <div className="pt-2 border-t border-line flex items-center justify-between text-xs">
            <span className="text-mute inline-flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-gold" /> Interior Lamps ({plan.lights.length})
            </span>
            <Button size="sm" variant={lampsOn ? 'primary' : 'glass'} onClick={() => setForceLamps((v) => !v)}>
              {lampsOn ? 'Night Lamps On' : 'Auto Dusk'}
            </Button>
          </div>
        </GlassCard>
      </div>

      {/* Location Picker (OSM Leaflet Fallback + Coordinates) + Sun-Path Diagram */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-semibold text-foam">Site Location (OSM / Coordinates)</h3>
            <div className="flex flex-wrap gap-1">
              {CITIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => onUpdatePlan({ ...plan, location: { ...plan.location, lat: c.lat, lng: c.lng, address: c.name } })}
                  className={`px-2 py-0.5 rounded-lg text-[11px] border ${
                    plan.location.address.includes(c.name) ? 'border-gold text-gold bg-[#E8B86D]/10' : 'border-line text-mute'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div className="h-52 rounded-xl overflow-hidden border border-line">
            <MapContainer center={[plan.location.lat, plan.location.lng]} zoom={11} className="w-full h-full">
              <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <Marker position={[plan.location.lat, plan.location.lng]} icon={markerIcon} />
              <MapClick
                onPick={(lat, lng) =>
                  onUpdatePlan({ ...plan, location: { ...plan.location, lat, lng, address: `${lat}, ${lng}` } })
                }
              />
            </MapContainer>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Latitude"
              type="number"
              step={0.01}
              value={plan.location.lat}
              onChange={(e) => onUpdatePlan({ ...plan, location: { ...plan.location, lat: Number(e.target.value) } })}
            />
            <Input
              label="Longitude"
              type="number"
              step={0.01}
              value={plan.location.lng}
              onChange={(e) => onUpdatePlan({ ...plan, location: { ...plan.location, lng: Number(e.target.value) } })}
            />
          </div>
        </GlassCard>

        {/* Sun Path Polar Overlay + Summer vs Winter */}
        <GlassCard className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-foam">Sun-Path & Solstice Comparison</h3>
            <div className="flex gap-2 text-xs">
              <Badge tone="gold">Summer: {sunReport.summerScore}/100</Badge>
              <Badge tone="teal">Winter: {sunReport.winterScore}/100</Badge>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <svg viewBox="-110 -110 220 220" className="w-48 h-48 mx-auto">
              <circle cx={0} cy={0} r={95} fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.16)" />
              <circle cx={0} cy={0} r={60} fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={0} y={-98} textAnchor="middle" fill="#93a0b8" fontSize={10}>N</text>
              <text x={100} y={4} textAnchor="middle" fill="#93a0b8" fontSize={10}>E</text>
              <text x={0} y={106} textAnchor="middle" fill="#93a0b8" fontSize={10}>S</text>
              <text x={-100} y={4} textAnchor="middle" fill="#93a0b8" fontSize={10}>W</text>
              <polyline
                fill="none"
                stroke="#E8B86D"
                strokeWidth={2}
                points={sunReport.summerPath
                  .filter((s) => s.altitude > 0)
                  .map((s) => {
                    const rad = (1 - s.altitude / (Math.PI / 2)) * 90;
                    return `${-Math.sin(s.azimuth) * rad},${Math.cos(s.azimuth) * rad}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#2EE6D6"
                strokeWidth={2}
                strokeDasharray="4 3"
                points={sunReport.winterPath
                  .filter((s) => s.altitude > 0)
                  .map((s) => {
                    const rad = (1 - s.altitude / (Math.PI / 2)) * 90;
                    return `${-Math.sin(s.azimuth) * rad},${Math.cos(s.azimuth) * rad}`;
                  })
                  .join(' ')}
              />
            </svg>

            <div className="space-y-2 text-xs text-mute">
              <p className="text-gold">● Solid gold: Summer Solstice path</p>
              <p className="text-teal">--- Dashed teal: Winter Solstice path</p>
              <div className="pt-2 space-y-1.5">
                {sunReport.tips.map((tip) => (
                  <p key={tip} className="glass rounded-xl p-2 text-foam/90">{tip}</p>
                ))}
              </div>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Room Sunlight Heatmap + BarChart */}
      <div className="grid lg:grid-cols-12 gap-5">
        <GlassCard className="lg:col-span-5 space-y-3">
          <h3 className="font-display font-semibold text-foam">Room Sunlight Hours Heatmap</h3>
          <svg viewBox={`-0.3 -0.3 ${plan.plot.width + 0.6} ${plan.plot.depth + 0.6}`} className="w-full h-56 rounded-xl bg-[#070b14] border border-line p-2">
            {plan.rooms
              .filter((r) => r.floor === 0)
              .map((r) => {
                const stat = sunReport.rooms.find((sr) => sr.roomId === r.id);
                const hrs = stat?.hours ?? 0;
                const fill = hrs >= 5 ? 'rgba(232,184,109,0.55)' : hrs >= 2 ? 'rgba(46,230,214,0.35)' : 'rgba(100,120,160,0.22)';
                const cx = r.polygon.reduce((s, p) => s + p.x, 0) / r.polygon.length;
                const cy = r.polygon.reduce((s, p) => s + p.y, 0) / r.polygon.length;
                return (
                  <g key={r.id}>
                    <polygon points={r.polygon.map((p) => `${p.x},${p.y}`).join(' ')} fill={fill} stroke="#e8eef9" strokeWidth={0.05} />
                    <text x={cx} y={cy} textAnchor="middle" fill="#fff" fontSize={0.42}>
                      {r.name} ({hrs}h)
                    </text>
                  </g>
                );
              })}
          </svg>
        </GlassCard>

        <GlassCard className="lg:col-span-7 space-y-3">
          <h3 className="font-display font-semibold text-foam">Per-Room Daylight Hours</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sunReport.rooms}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" stroke="#93a0b8" fontSize={11} />
                <YAxis stroke="#93a0b8" fontSize={11} />
                <Tooltip contentStyle={{ background: '#101826', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                <Bar dataKey="hours" fill="#E8B86D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
