import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Line, OrbitControls, Text } from '@react-three/drei';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  Copy,
  Footprints,
  Layers,
  Lock,
  Move,
  Palette,
  Play,
  RotateCw,
  Ruler,
  Scale,
  Sofa,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  CATALOG,
  FLOOR_FINISHES,
  PAINT_SWATCHES,
  STYLE_LIST,
  STYLE_PRESETS,
  bbox,
  estimateCost,
  formatLakhCrore,
  pointInPoly,
  uid,
  type FurnitureInst,
  type RoofType,
  type StyleName,
} from '@aih/shared';
import { Badge, Button, GlassCard, Input, Select } from '@/components/ui';
import { autosaveProject } from '@/features/projects/projectApi';
import { HouseView } from '@/three/HouseView';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';

export function Viewer3DPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const plan = usePlanStore((s) => s.plan);
  const projectId = usePlanStore((s) => s.projectId);
  const projectName = usePlanStore((s) => s.projectName);
  const dirty = usePlanStore((s) => s.dirty);
  const selectedRoomId = usePlanStore((s) => s.selectedRoomId);
  const selectedWallId = usePlanStore((s) => s.selectedWallId);
  const selectedFurnitureId = usePlanStore((s) => s.selectedFurnitureId);
  const setPlan = usePlanStore((s) => s.setPlan);
  const selectRoom = usePlanStore((s) => s.selectRoom);
  const selectWall = usePlanStore((s) => s.selectWall);
  const selectFurniture = usePlanStore((s) => s.selectFurniture);
  const markSaved = usePlanStore((s) => s.markSaved);

  const controlsRef = useRef<OrbitImpl>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);

  const [cut, setCut] = useState(12);
  const [explode, setExplode] = useState(0);
  const [floorOnly, setFloorOnly] = useState<number | null>(null);
  const [showCeilings, setShowCeilings] = useState(false);
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<THREE.Vector3[]>([]);
  const [building, setBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState(1);
  const [searchCat, setSearchCat] = useState('');
  const [fitSku, setFitSku] = useState('sofa-3');

  // Autosave two-way edits
  useEffect(() => {
    if (!dirty || !projectId) return;
    const id = window.setTimeout(async () => {
      try {
        await autosaveProject(projectId, { plan, name: projectName }, !user);
        markSaved();
      } catch {
        /* retry on next edit */
      }
    }, 1800);
    return () => window.clearTimeout(id);
  }, [dirty, projectId, plan, projectName, user, markSaved]);

  // Build time-lapse animation
  useEffect(() => {
    if (!building) return;
    setBuildProgress(0.05);
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / 3800);
      setBuildProgress(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else setBuilding(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [building]);

  const cost = useMemo(() => estimateCost(plan), [plan]);

  // Detect overlapping furniture pairs on the same floor
  const collidingIds = useMemo(() => {
    const bad = new Set<string>();
    const list = plan.furniture;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.floor !== b.floor || a.procedural === 'rug' || b.procedural === 'rug') continue;
        const dx = Math.abs(a.position.x - b.position.x);
        const dz = Math.abs(a.position.z - b.position.z);
        if (dx < (a.dimensions.w * a.scale.x + b.dimensions.w * b.scale.x) * 0.44 && dz < (a.dimensions.d * a.scale.z + b.dimensions.d * b.scale.z) * 0.44) {
          bad.add(a.id);
          bad.add(b.id);
        }
      }
    }
    return bad;
  }, [plan.furniture]);

  const activeRoom = plan.rooms.find((r) => r.id === selectedRoomId) ?? plan.rooms[0];
  const selectedFurniture = plan.furniture.find((f) => f.id === selectedFurnitureId);
  const selectedWall = plan.walls.find((w) => w.id === selectedWallId);

  const fitResult = useMemo(() => {
    const item = CATALOG.find((c) => c.sku === fitSku);
    if (!item || !activeRoom) return null;
    const b = bbox(activeRoom.polygon);
    const fits = b.w >= item.dimensions.w + 0.6 && b.h >= item.dimensions.d + 0.6;
    return { item, fits, roomName: activeRoom.name };
  }, [fitSku, activeRoom]);

  function applyStylePreset(style: StyleName) {
    const preset = STYLE_PRESETS[style];
    setPlan({
      ...plan,
      style,
      rooms: plan.rooms.map((r) => ({
        ...r,
        materials: {
          wall: preset.wall,
          floor: r.type === 'bathroom' ? 'tile-blue' : r.type === 'kitchen' ? 'granite' : preset.floor,
          ceiling: preset.ceiling,
        },
      })),
    });
    toast.success(`Applied ${style} style preset`);
  }

  function dropIn3D(sku: string) {
    const cat = CATALOG.find((c) => c.sku === sku);
    if (!cat) return;
    const targetRoom = activeRoom;
    const b = targetRoom ? bbox(targetRoom.polygon) : { minX: 1, maxX: plan.plot.width - 1, minY: 1, maxY: plan.plot.depth - 1 };
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minY + b.maxY) / 2;
    const floorSpec = plan.floors.find((f) => f.level === (targetRoom?.floor ?? 0));
    const inst: FurnitureInst = {
      id: uid('fur'),
      catalogId: cat.sku,
      name: cat.name,
      category: cat.category,
      procedural: cat.procedural,
      floor: targetRoom?.floor ?? 0,
      roomId: targetRoom?.id,
      position: { x: cx, y: floorSpec?.elevation ?? 0, z: cz },
      rotation: 0,
      scale: { x: 1, y: 1, z: 1 },
      dimensions: { ...cat.dimensions },
      material: cat.materials[0] ?? 'wood',
      color: cat.color,
      price: cat.price,
      locked: false,
    };
    setPlan({ ...plan, furniture: [...plan.furniture, inst] });
    selectFurniture(inst.id);
  }

  function setCameraPreset(preset: 'iso' | 'top' | 'front' | 'court') {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cx = plan.plot.width / 2;
    const cz = plan.plot.depth / 2;
    ctrl.target.set(cx, 1.4, cz);
    if (preset === 'iso') ctrl.object.position.set(cx + 12, 10, cz + 12);
    if (preset === 'top') ctrl.object.position.set(cx, 22, cz + 0.01);
    if (preset === 'front') ctrl.object.position.set(cx, 3.2, cz + 14);
    if (preset === 'court') ctrl.object.position.set(cx - 8, 5, cz - 8);
    ctrl.update();
  }

  function saveScreenshot() {
    const canvas = canvasWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.name.replace(/\s+/g, '-')}-3d.png`;
    a.click();
    toast.success('3D PNG captured');
  }

  function saveBookmark() {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const p = ctrl.object.position;
    const t = ctrl.target;
    const name = `View ${plan.bookmarks.length + 1}`;
    setPlan({
      ...plan,
      bookmarks: [
        ...plan.bookmarks,
        { id: uid('bm'), name, position: { x: p.x, y: p.y, z: p.z }, target: { x: t.x, y: t.y, z: t.z } },
      ],
    });
    toast.success(`Saved ${name}`);
  }

  const filteredCatalog = useMemo(() => {
    const q = searchCat.trim().toLowerCase();
    return CATALOG.filter((c) => !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)).slice(0, 18);
  }, [searchCat]);

  return (
    <div className="flex-1 flex flex-col">
      {/* Top 3D Control Bar */}
      <div className="glass border-x-0 border-t-0 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-semibold text-foam">{plan.name}</span>
          <Badge tone={cost.overBudget ? 'danger' : 'gold'}>
            {formatLakhCrore(cost.total)} {cost.overBudget ? '· Over budget' : ''}
          </Badge>
          {collidingIds.size > 0 && (
            <Badge tone="danger">
              <AlertTriangle className="w-3 h-3" />
              {collidingIds.size} overlapping items
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['iso', 'top', 'front', 'court'] as const).map((p) => (
            <Button key={p} size="sm" variant="glass" onClick={() => setCameraPreset(p)}>
              {p === 'iso' ? 'Iso' : p === 'top' ? 'Top' : p === 'front' ? 'Front' : 'Angle'}
            </Button>
          ))}
          <Button size="sm" variant={measureMode ? 'secondary' : 'glass'} onClick={() => { setMeasureMode((v) => !v); setMeasurePts([]); }} icon={<Ruler className="w-3.5 h-3.5" />}>
            Measure
          </Button>
          <Button size="sm" variant="glass" onClick={() => setBuilding(true)} icon={<Play className="w-3.5 h-3.5 text-teal" />}>
            Build Sequence
          </Button>
          <Button size="sm" variant="glass" onClick={saveBookmark} icon={<BookmarkPlus className="w-3.5 h-3.5" />} title="Save viewpoint" />
          <Button size="sm" variant="glass" onClick={saveScreenshot} icon={<Camera className="w-3.5 h-3.5" />} title="Capture PNG" />
          <Button size="sm" variant="primary" onClick={() => navigate('/walkthrough')} icon={<Footprints className="w-3.5 h-3.5" />}>
            Walk Inside
          </Button>
        </div>
      </div>

      {/* Main 3D Studio Grid */}
      <div className="flex-1 grid lg:grid-cols-[270px_1fr_290px] min-h-[600px]">
        {/* Left: Style Presets, Materials, Section/Explode */}
        <aside className="border-r border-line p-4 space-y-5 bg-white/[0.02] overflow-y-auto">
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gold flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" /> Section & Floors
            </h2>
            <label className="block text-xs text-mute">
              Cut-away height: {cut >= 10 ? 'Full' : `${cut.toFixed(1)}m`}
              <input type="range" min={0.4} max={12} step={0.2} value={cut} onChange={(e) => setCut(Number(e.target.value))} className="w-full accent-[#E8B86D]" />
            </label>
            <label className="block text-xs text-mute">
              Explode floors: {explode.toFixed(1)}x
              <input type="range" min={0} max={1.5} step={0.1} value={explode} onChange={(e) => setExplode(Number(e.target.value))} className="w-full accent-[#2EE6D6]" />
            </label>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setFloorOnly(null)}
                className={`px-2 py-1 rounded-lg text-xs ${floorOnly === null ? 'bg-[#E8B86D] text-[#070B14]' : 'bg-white/5 text-mute'}`}
              >
                All
              </button>
              {plan.floors.map((f) => (
                <button
                  key={f.level}
                  type="button"
                  onClick={() => setFloorOnly(f.level)}
                  className={`px-2 py-1 rounded-lg text-xs ${floorOnly === f.level ? 'bg-[#E8B86D] text-[#070B14]' : 'bg-white/5 text-mute'}`}
                >
                  {f.name}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between text-xs text-mute cursor-pointer">
              <span>Show ceilings</span>
              <input type="checkbox" checked={showCeilings} onChange={(e) => setShowCeilings(e.target.checked)} className="accent-[#2EE6D6]" />
            </label>
            <Select label="Roof Type" value={plan.roof.type} onChange={(e) => setPlan({ ...plan, roof: { ...plan.roof, type: e.target.value as RoofType } })}>
              <option value="flat">Flat Terrace</option>
              <option value="gable">Gable Pitched</option>
              <option value="hip">Hip Roof</option>
            </Select>
          </div>

          <div className="space-y-2 pt-3 border-t border-line">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-teal flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" /> 1-Click Style Presets
            </h2>
            <div className="grid grid-cols-2 gap-1.5">
              {STYLE_LIST.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => applyStylePreset(st)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs capitalize border transition ${
                    plan.style === st ? 'border-gold bg-[#E8B86D]/15 text-gold' : 'border-line bg-white/5 text-mute hover:text-foam'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {activeRoom && (
            <div className="space-y-2.5 pt-3 border-t border-line">
              <Select label="Room Material Target" value={activeRoom.id} onChange={(e) => selectRoom(e.target.value)}>
                {plan.rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </Select>
              <Select
                label="Floor Finish"
                value={activeRoom.materials.floor}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    rooms: plan.rooms.map((r) => (r.id === activeRoom.id ? { ...r, materials: { ...r.materials, floor: e.target.value } } : r)),
                  })
                }
              >
                {FLOOR_FINISHES.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </Select>
              <div className="space-y-1">
                <span className="text-xs text-mute">Wall Swatches</span>
                <div className="flex flex-wrap gap-1.5">
                  {PAINT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      onClick={() =>
                        setPlan({
                          ...plan,
                          rooms: plan.rooms.map((r) => (r.id === activeRoom.id ? { ...r, materials: { ...r.materials, wall: sw.hex } } : r)),
                        })
                      }
                      className="w-6 h-6 rounded-full border border-white/25"
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom wall colour"
                    value={activeRoom.materials.wall}
                    onChange={(e) =>
                      setPlan({
                        ...plan,
                        rooms: plan.rooms.map((r) => (r.id === activeRoom.id ? { ...r, materials: { ...r.materials, wall: e.target.value } } : r)),
                      })
                    }
                    className="w-6 h-6 rounded-full bg-transparent cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {plan.bookmarks.length > 0 && (
            <div className="space-y-1.5 pt-3 border-t border-line">
              <p className="text-xs font-semibold text-mute">Saved Viewpoints</p>
              <div className="flex flex-wrap gap-1.5">
                {plan.bookmarks.map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => {
                      const ctrl = controlsRef.current;
                      if (!ctrl) return;
                      ctrl.object.position.set(bm.position.x, bm.position.y, bm.position.z);
                      ctrl.target.set(bm.target.x, bm.target.y, bm.target.z);
                      ctrl.update();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/5 text-xs text-foam hover:border-gold border border-line"
                  >
                    {bm.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Center 3D Viewport */}
        <div ref={canvasWrapRef} className="relative bg-[#070b14] min-h-[540px]">
          <Canvas shadows gl={{ preserveDrawingBuffer: true }} dpr={[1, 1.5]} camera={{ position: [14, 10, 14], fov: 45 }}>
            <color attach="background" args={['#09101d']} />
            <ambientLight intensity={0.55} />
            <hemisphereLight args={['#ffe4b5', '#1d2d44', 0.45]} />
            <directionalLight position={[16, 20, 12]} intensity={1.65} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
            <HouseView
              plan={plan}
              cut={cut}
              explode={explode}
              floorOnly={floorOnly}
              showCeilings={showCeilings}
              buildProgress={buildProgress}
              selectedRoomId={selectedRoomId}
              selectedWallId={selectedWallId}
              selectedFurnitureId={selectedFurnitureId}
              transformMode={transformMode}
              collidingIds={collidingIds}
              onSelectRoom={selectRoom}
              onSelectWall={selectWall}
              onSelectFurniture={selectFurniture}
              onTransformFurniture={(id, pos, rot, scale) => {
                setPlan({
                  ...plan,
                  furniture: plan.furniture.map((f) => {
                    if (f.id !== id) return f;
                    const host = plan.rooms.find((r) => r.floor === f.floor && pointInPoly({ x: pos.x, y: pos.z }, r.polygon));
                    return { ...f, position: pos, rotation: rot, scale, roomId: host?.id ?? f.roomId };
                  }),
                });
              }}
              onFloorClick={(pt) => {
                if (!measureMode) return;
                setMeasurePts((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
              }}
            />

            {measurePts.length === 2 && (
              <group>
                <Line points={[measurePts[0], measurePts[1]]} color="#2EE6D6" lineWidth={2.5} />
                <Text
                  position={[
                    (measurePts[0].x + measurePts[1].x) / 2,
                    Math.max(measurePts[0].y, measurePts[1].y) + 0.35,
                    (measurePts[0].z + measurePts[1].z) / 2,
                  ]}
                  fontSize={0.35}
                  color="#E8B86D"
                >
                  {`${measurePts[0].distanceTo(measurePts[1]).toFixed(2)} m`}
                </Text>
              </group>
            )}

            <OrbitControls ref={controlsRef} target={[plan.plot.width / 2, 1.4, plan.plot.depth / 2]} />
          </Canvas>
          {measureMode && (
            <div className="absolute top-3 left-3 glass rounded-xl px-3 py-1.5 text-xs text-teal">
              Click two points in 3D to measure distance
            </div>
          )}
        </div>

        {/* Right: Furniture Gizmos + Fit Checker + Catalog Drop */}
        <aside className="border-l border-line p-4 space-y-4 bg-white/[0.02] overflow-y-auto">
          {selectedFurniture ? (
            <GlassCard padding="sm" className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-gold">{selectedFurniture.name}</h3>
                <span className="text-xs text-teal">{formatLakhCrore(selectedFurniture.price)}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <Button size="sm" variant={transformMode === 'translate' ? 'primary' : 'glass'} onClick={() => setTransformMode('translate')} icon={<Move className="w-3.5 h-3.5" />}>
                  Move
                </Button>
                <Button size="sm" variant={transformMode === 'rotate' ? 'primary' : 'glass'} onClick={() => setTransformMode('rotate')} icon={<RotateCw className="w-3.5 h-3.5" />}>
                  Rotate
                </Button>
                <Button size="sm" variant={transformMode === 'scale' ? 'primary' : 'glass'} onClick={() => setTransformMode('scale')} icon={<Scale className="w-3.5 h-3.5" />}>
                  Scale
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="glass"
                  onClick={() =>
                    setPlan({
                      ...plan,
                      furniture: plan.furniture.map((f) => (f.id === selectedFurniture.id ? { ...f, locked: !f.locked } : f)),
                    })
                  }
                  icon={selectedFurniture.locked ? <Lock className="w-3.5 h-3.5 text-gold" /> : <Unlock className="w-3.5 h-3.5" />}
                >
                  {selectedFurniture.locked ? 'Unlock' : 'Lock'}
                </Button>
                <Button
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    const copy: FurnitureInst = {
                      ...selectedFurniture,
                      id: uid('fur'),
                      position: { ...selectedFurniture.position, x: selectedFurniture.position.x + 0.6 },
                    };
                    setPlan({ ...plan, furniture: [...plan.furniture, copy] });
                    selectFurniture(copy.id);
                  }}
                  icon={<Copy className="w-3.5 h-3.5" />}
                >
                  Duplicate
                </Button>
              </div>
              <Button
                size="sm"
                variant="danger"
                className="w-full"
                onClick={() => {
                  setPlan({ ...plan, furniture: plan.furniture.filter((f) => f.id !== selectedFurniture.id) });
                  selectFurniture(null);
                }}
                icon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Remove from Room
              </Button>
            </GlassCard>
          ) : selectedWall ? (
            <GlassCard padding="sm" className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-teal">Selected Wall</h3>
              <Input
                label="Thickness (m)"
                type="number"
                step={0.02}
                min={0.08}
                max={0.45}
                value={selectedWall.thickness}
                onChange={(e) =>
                  setPlan({ ...plan, walls: plan.walls.map((w) => (w.id === selectedWall.id ? { ...w, thickness: Number(e.target.value) } : w)) })
                }
              />
              <Input
                label="Height (m)"
                type="number"
                step={0.1}
                min={0.8}
                max={4.5}
                value={selectedWall.height}
                onChange={(e) =>
                  setPlan({ ...plan, walls: plan.walls.map((w) => (w.id === selectedWall.id ? { ...w, height: Number(e.target.value) } : w)) })
                }
              />
            </GlassCard>
          ) : null}

          {/* Furniture Fit Checker */}
          <GlassCard padding="sm" className="space-y-2">
            <p className="text-xs font-semibold text-foam">Furniture Fit Checker</p>
            <Select value={fitSku} onChange={(e) => setFitSku(e.target.value)} className="text-xs">
              {CATALOG.slice(0, 20).map((c) => (
                <option key={c.sku} value={c.sku}>
                  {c.name} ({c.dimensions.w}×{c.dimensions.d}m)
                </option>
              ))}
            </Select>
            {fitResult && (
              <p className={`text-xs flex items-center gap-1.5 ${fitResult.fits ? 'text-[#8ddeb6]' : 'text-[#ff8b7a]'}`}>
                {fitResult.fits ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {fitResult.fits
                  ? `Fits comfortably in ${fitResult.roomName} with 60cm+ clearance.`
                  : `Tight fit for ${fitResult.roomName} — check walkway clearance.`}
              </p>
            )}
          </GlassCard>

          {/* Catalog Quick Drop */}
          <div className="space-y-2 pt-2 border-t border-line">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-teal flex items-center gap-1.5">
              <Sofa className="w-3.5 h-3.5" /> Drop Furniture
            </h3>
            <Input placeholder="Search sofa, bed, lamp..." value={searchCat} onChange={(e) => setSearchCat(e.target.value)} />
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {filteredCatalog.map((c) => (
                <button
                  key={c.sku}
                  type="button"
                  onClick={() => dropIn3D(c.sku)}
                  className="w-full glass rounded-xl p-2.5 text-left hover:border-gold/50 transition flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foam truncate">{c.name}</p>
                    <p className="text-[10px] text-mute">
                      {c.dimensions.w}×{c.dimensions.d}m · {c.category}
                    </p>
                  </div>
                  <span className="text-xs text-gold font-medium shrink-0">{formatLakhCrore(c.price)}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
