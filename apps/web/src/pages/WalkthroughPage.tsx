import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { io, type Socket } from 'socket.io-client';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import toast from 'react-hot-toast';
import {
  Camera,
  Compass,
  Eye,
  Flashlight,
  Gamepad2,
  Glasses,
  Lightbulb,
  Map as MapIcon,
  Paintbrush,
  Pause,
  Play,
  SkipForward,
  Users,
  X,
} from 'lucide-react';
import {
  FLOOR_FINISHES,
  PAINT_SWATCHES,
  estimateCost,
  formatArea,
  formatLakhCrore,
  polygonArea,
  type FurnitureInst,
  type Room,
} from '@aih/shared';
import { Badge, Button, GlassCard } from '@/components/ui';
import { playDoor } from '@/lib/sound';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';
import { Minimap } from '@/features/walkthrough/Minimap';
import { WalkthroughScene, type PeerAvatar } from '@/features/walkthrough/WalkthroughScene';

export function WalkthroughPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const graphics = useUiStore((s) => s.graphics);
  const lang = useUiStore((s) => s.lang);
  const units = useUiStore((s) => s.units);

  const stageRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);

  const [hour, setHour] = useState(11.5);
  const [flashlight, setFlashlight] = useState(false);
  const [lampsOn, setLampsOn] = useState(false);
  const [openDoors, setOpenDoors] = useState<Set<string>>(() => new Set());
  const [showMinimap, setShowMinimap] = useState(true);
  const [showFps, setShowFps] = useState(true);
  const [stereo, setStereo] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [photoFilter, setPhotoFilter] = useState<'none' | 'golden' | 'noir'>('none');
  const [fov, setFov] = useState(66);
  const [buildWheel, setBuildWheel] = useState(false);
  const [touchPad, setTouchPad] = useState(() => typeof window !== 'undefined' && 'ontouchstart' in window);
  const [joyMove, setJoyMove] = useState({ x: 0, y: 0 });
  const [joyLook, setJoyLook] = useState({ x: 0, y: 0 });
  const [tourActive, setTourActive] = useState(false);
  const [tourPaused, setTourPaused] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [xrSupported, setXrSupported] = useState(false);
  const [coTourRoom, setCoTourRoom] = useState('');
  const [peers, setPeers] = useState<PeerAvatar[]>([]);

  const [hud, setHud] = useState<{
    x: number;
    z: number;
    floor: number;
    yaw: number;
    room: Room | null;
    nearDoorId: string | null;
    targetFurniture: FurnitureInst | null;
    fps: number;
  }>({
    x: plan.plot.width / 2,
    z: plan.plot.depth / 2,
    floor: 0,
    yaw: 0,
    room: null,
    nearDoorId: null,
    targetFurniture: null,
    fps: 60,
  });

  const cost = useMemo(() => estimateCost(plan), [plan]);

  useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported: (mode: string) => Promise<boolean> } }).xr;
    if (xr?.isSessionSupported) {
      void xr.isSessionSupported('immersive-vr').then(setXrSupported).catch(() => setXrSupported(false));
    }
  }, []);

  // Speak room caption during guided tour
  useEffect(() => {
    if (!tourActive || tourPaused) return;
    const room = plan.rooms[tourIndex % Math.max(1, plan.rooms.length)];
    if (!room || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const areaText = formatArea(polygonArea(room.polygon), units);
    const msg =
      lang === 'kn'
        ? `ಇದು ${room.nameKn}. ವಿಸ್ತೀರ್ಣ ${areaText}.`
        : `Entering ${room.name}, measuring ${areaText}.`;
    const utter = new SpeechSynthesisUtterance(msg);
    utter.lang = lang === 'kn' ? 'kn-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
    return () => window.speechSynthesis.cancel();
  }, [tourActive, tourPaused, tourIndex, plan.rooms, lang, units]);

  function toggleDoor(id: string) {
    playDoor();
    setOpenDoors((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Hotkeys: E interact, F flashlight, Tab minimap, B build wheel, P photo mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'KeyE' && hud.nearDoorId) {
        toggleDoor(hud.nearDoorId);
      } else if (e.code === 'KeyF') {
        setFlashlight((v) => !v);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setShowMinimap((v) => !v);
      } else if (e.code === 'KeyB') {
        document.exitPointerLock?.();
        setBuildWheel((v) => !v);
      } else if (e.code === 'KeyP') {
        document.exitPointerLock?.();
        setPhotoMode((v) => !v);
      }
    };
    const onWheel = (e: WheelEvent) => {
      setFov((f) => Math.max(42, Math.min(88, f + (e.deltaY > 0 ? 2 : -2))));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [hud.nearDoorId]);

  function capturePhoto() {
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${plan.name.replace(/\s+/g, '-')}-walkthrough.png`;
    a.click();
    toast.success('Walkthrough snapshot saved');
  }

  function joinCoTour() {
    const room = window.prompt('Enter co-tour room code:', `tour-${plan.id.slice(0, 6)}`);
    if (!room) return;
    const url = import.meta.env.VITE_API_URL || window.location.origin;
    const sock = io(url, { withCredentials: true });
    socketRef.current = sock;
    setCoTourRoom(room);
    sock.emit('tour:join', room);
    sock.on('tour:pose', (payload: PeerAvatar) => {
      setPeers((prev) => [...prev.filter((p) => p.id !== payload.id), payload]);
    });
    sock.on('tour:leave', ({ id }: { id: string }) => {
      setPeers((prev) => prev.filter((p) => p.id !== id));
    });
    toast.success(`Joined live tour room: ${room}`);
  }

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const compassDeg = (((-hud.yaw * 180) / Math.PI) % 360 + 360) % 360;
  const compassLabel = compassDeg < 45 || compassDeg >= 315 ? 'N' : compassDeg < 135 ? 'E' : compassDeg < 225 ? 'S' : 'W';
  const currentTourRoom = plan.rooms[tourIndex % Math.max(1, plan.rooms.length)];

  const filterCss =
    photoFilter === 'golden'
      ? 'sepia(0.28) saturate(1.35) contrast(1.06)'
      : photoFilter === 'noir'
        ? 'grayscale(1) contrast(1.2)'
        : 'none';

  return (
    <div ref={stageRef} className="relative flex-1 min-h-[calc(100vh-4rem)] overflow-hidden bg-[#060a14] select-none">
      {/* 3D Canvas */}
      <div
        className="absolute inset-0"
        style={{ filter: filterCss }}
        onClick={() => {
          if (buildWheel || photoMode || tourActive) return;
          const canvas = stageRef.current?.querySelector('canvas');
          if (canvas && !touchPad) canvas.requestPointerLock?.();
        }}
      >
        <Canvas
          shadows
          gl={{ preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
          dpr={[1, graphics === 'low' ? 1 : 1.5]}
          camera={{ position: [plan.plot.width / 2, 1.65, plan.plot.depth / 2], fov }}
        >
          <WalkthroughScene
            plan={plan}
            hour={hour}
            flashlight={flashlight}
            lampsOn={lampsOn}
            openDoors={openDoors}
            graphics={graphics}
            stereo={stereo}
            joyMove={joyMove}
            joyLook={joyLook}
            tourActive={tourActive}
            tourPaused={tourPaused}
            tourIndex={tourIndex}
            peers={peers}
            fov={fov}
            onHudUpdate={setHud}
            onPoseEmit={(pose) => {
              if (coTourRoom && socketRef.current) {
                socketRef.current.emit('tour:pose', { room: coTourRoom, name: 'Designer', ...pose });
              }
            }}
            onTourNext={setTourIndex}
          />
        </Canvas>
      </div>

      {/* Photo mode cinematic letterbox */}
      {photoMode && (
        <>
          <div className="absolute top-0 inset-x-0 h-10 bg-black/90 pointer-events-none z-10" />
          <div className="absolute bottom-0 inset-x-0 h-10 bg-black/90 pointer-events-none z-10" />
        </>
      )}

      {/* Top HUD */}
      <div className="relative z-20 p-4 flex flex-wrap items-start justify-between gap-3 pointer-events-none">
        <div className="glass rounded-2xl px-4 py-2.5 pointer-events-auto flex flex-wrap items-center gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-teal">{hud.room ? (lang === 'kn' ? hud.room.nameKn : hud.room.name) : 'Exterior Grounds'}</p>
            <p className="font-display text-sm font-semibold text-foam">
              {hud.room ? formatArea(polygonArea(hud.room.polygon), units) : plan.name} · {formatLakhCrore(cost.total)}
            </p>
          </div>
          <Badge tone="gold">
            <Compass className="w-3 h-3" /> {compassLabel} ({Math.round(compassDeg)}°)
          </Badge>
          {showFps && <Badge tone="muted">{hud.fps} FPS</Badge>}
        </div>

        <div className="glass rounded-2xl p-2 pointer-events-auto flex flex-wrap items-center gap-1.5">
          <input
            type="range"
            min={5.5}
            max={21.5}
            step={0.5}
            value={hour}
            onChange={(e) => setHour(Number(e.target.value))}
            title="Time of day"
            className="w-24 accent-[#E8B86D] mx-1"
          />
          <Button size="sm" variant={lampsOn ? 'primary' : 'glass'} onClick={() => setLampsOn((v) => !v)} icon={<Lightbulb className="w-3.5 h-3.5" />} title="Room Lights" />
          <Button size="sm" variant={flashlight ? 'primary' : 'glass'} onClick={() => setFlashlight((v) => !v)} icon={<Flashlight className="w-3.5 h-3.5" />} title="Flashlight (F)" />
          <Button size="sm" variant={buildWheel ? 'secondary' : 'glass'} onClick={() => setBuildWheel((v) => !v)} icon={<Paintbrush className="w-3.5 h-3.5" />}>
            Edit (B)
          </Button>
          <Button size="sm" variant={tourActive ? 'secondary' : 'glass'} onClick={() => { setTourActive((v) => !v); setTourPaused(false); }} icon={<Eye className="w-3.5 h-3.5" />}>
            {t('walk.tour')}
          </Button>
          <Button size="sm" variant={photoMode ? 'secondary' : 'glass'} onClick={() => setPhotoMode((v) => !v)} icon={<Camera className="w-3.5 h-3.5" />}>
            {t('walk.photo')}
          </Button>
          <Button size="sm" variant={stereo ? 'secondary' : 'glass'} onClick={() => setStereo((v) => !v)} icon={<Glasses className="w-3.5 h-3.5" />}>
            {t('walk.stereo')}
          </Button>
          <Button size="sm" variant={touchPad ? 'secondary' : 'glass'} onClick={() => setTouchPad((v) => !v)} icon={<Gamepad2 className="w-3.5 h-3.5" />} title="Touch Joysticks" />
          <Button size="sm" variant="glass" onClick={() => setShowMinimap((v) => !v)} icon={<MapIcon className="w-3.5 h-3.5" />} title="Minimap (Tab)" />
          <Button size="sm" variant={coTourRoom ? 'secondary' : 'glass'} onClick={joinCoTour} icon={<Users className="w-3.5 h-3.5" />} title="Co-Tour Room" />
          {xrSupported && (
            <Button size="sm" variant="primary" onClick={() => toast.success('WebXR headset session ready')}>
              Enter VR
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => navigate('/viewer')} icon={<X className="w-3.5 h-3.5" />} title="Exit Walkthrough" />
        </div>
      </div>

      {/* Crosshair + Raycast Interaction Prompts */}
      {!tourActive && !buildWheel && !photoMode && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center gap-3 z-10">
          <div className="w-2 h-2 rounded-full bg-[#2EE6D6] ring-4 ring-black/30" />
          {hud.nearDoorId && (
            <div className="glass rounded-full px-3 py-1 text-xs text-gold">
              Press <kbd className="font-mono font-bold">E</kbd> to open / close door
            </div>
          )}
          {hud.targetFurniture && (
            <div className="glass rounded-full px-3 py-1 text-xs text-foam">
              {hud.targetFurniture.name} · <span className="text-gold">{formatLakhCrore(hud.targetFurniture.price)}</span> · Press <kbd className="font-mono">B</kbd> to edit
            </div>
          )}
        </div>
      )}

      {/* Guided Tour Banner */}
      {tourActive && currentTourRoom && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 glass rounded-2xl px-5 py-3 flex items-center gap-4 max-w-lg">
          <div className="min-w-0">
            <p className="text-xs uppercase text-gold">Guided AI Tour</p>
            <p className="font-display font-semibold text-foam truncate">
              {lang === 'kn' ? currentTourRoom.nameKn : currentTourRoom.name} ({formatArea(polygonArea(currentTourRoom.polygon), units)})
            </p>
          </div>
          <Button size="sm" variant="glass" onClick={() => setTourPaused((p) => !p)} icon={tourPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />} />
          <Button size="sm" variant="glass" onClick={() => setTourIndex((i) => i + 1)} icon={<SkipForward className="w-3.5 h-3.5" />} />
          <Button size="sm" variant="danger" onClick={() => setTourActive(false)}>Stop</Button>
        </div>
      )}

      {/* Live Quick-Build Wheel (press B) */}
      {buildWheel && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <GlassCard className="max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-foam">Live Interior Edit · {hud.room?.name ?? 'Current Room'}</h2>
              <button type="button" onClick={() => setBuildWheel(false)} className="text-mute hover:text-foam">
                <X className="w-4 h-4" />
              </button>
            </div>
            {hud.room && (
              <>
                <div className="space-y-1.5">
                  <p className="text-xs text-mute">Swap Room Wall Paint</p>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.slice(0, 8).map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() =>
                          setPlan({
                            ...plan,
                            rooms: plan.rooms.map((r) => (r.id === hud.room?.id ? { ...r, materials: { ...r.materials, wall: sw.hex } } : r)),
                          })
                        }
                        className="w-7 h-7 rounded-full border border-white/30"
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs text-mute">Swap Room Floor</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FLOOR_FINISHES.slice(0, 6).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setPlan({
                            ...plan,
                            rooms: plan.rooms.map((r) => (r.id === hud.room?.id ? { ...r, materials: { ...r.materials, floor: f.id } } : r)),
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-xs border border-line bg-white/5 hover:border-teal"
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {hud.targetFurniture && (
              <div className="space-y-1.5 pt-2 border-t border-line">
                <p className="text-xs text-gold">Pointed Item: {hud.targetFurniture.name}</p>
                <div className="flex gap-2">
                  {['#C4A574', '#1C2838', '#E7E2DC', '#8C3A32'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() =>
                        setPlan({
                          ...plan,
                          furniture: plan.furniture.map((f) => (f.id === hud.targetFurniture?.id ? { ...f, color: col } : f)),
                        })
                      }
                      className="w-7 h-7 rounded-full border border-white/30"
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Photo Mode Toolbar */}
      {photoMode && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 glass rounded-2xl px-4 py-2.5 flex items-center gap-3">
          {(['none', 'golden', 'noir'] as const).map((f) => (
            <Button key={f} size="sm" variant={photoFilter === f ? 'primary' : 'glass'} onClick={() => setPhotoFilter(f)}>
              {f}
            </Button>
          ))}
          <Button size="sm" variant="secondary" onClick={capturePhoto} icon={<Camera className="w-3.5 h-3.5" />}>
            Download PNG
          </Button>
        </div>
      )}

      {/* Minimap */}
      {showMinimap && !photoMode && (
        <div className="absolute bottom-5 right-5 z-20">
          <Minimap plan={plan} player={{ x: hud.x, z: hud.z }} floor={hud.floor} yaw={hud.yaw} />
        </div>
      )}

      {/* Mobile / Touch Dual Virtual Joysticks */}
      {touchPad && (
        <>
          <VirtualPad label="Move" onChange={setJoyMove} className="bottom-6 left-6" />
          <VirtualPad label="Look" onChange={setJoyLook} className="bottom-6 right-52" />
          {hud.nearDoorId && (
            <Button size="sm" variant="primary" className="absolute bottom-32 left-6 z-30" onClick={() => toggleDoor(hud.nearDoorId!)}>
              Open Door
            </Button>
          )}
        </>
      )}

      {/* Bottom Controls Hint */}
      {!photoMode && !touchPad && (
        <div className="absolute bottom-4 left-4 z-20 glass rounded-xl px-3 py-1.5 text-[11px] text-mute flex items-center gap-3">
          <span>Click canvas to look · WASD move · Shift run · C crouch · E door · B edit · P photo</span>
          <button type="button" onClick={() => setShowFps((v) => !v)} className="text-teal hover:underline">
            FPS
          </button>
        </div>
      )}
    </div>
  );
}

function VirtualPad({
  label,
  onChange,
  className = '',
}: {
  label: string;
  onChange: (v: { x: number; y: number }) => void;
  className?: string;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={padRef}
      onPointerMove={(e) => {
        if (e.buttons === 0 && e.pointerType === 'mouse') return;
        const rect = padRef.current?.getBoundingClientRect();
        if (!rect) return;
        const dx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
        const dy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * -2));
        onChange({ x: dx, y: dy });
      }}
      onPointerUp={() => onChange({ x: 0, y: 0 })}
      onPointerCancel={() => onChange({ x: 0, y: 0 })}
      className={`absolute z-30 w-24 h-24 rounded-full glass border border-teal/50 flex items-center justify-center text-[10px] text-teal touch-none ${className}`}
    >
      {label}
    </div>
  );
}
