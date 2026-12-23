import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import {
  ArrowUpRight,
  Box,
  Columns,
  DoorOpen,
  Eraser,
  Layers,
  Maximize2,
  MousePointer,
  Plus,
  Redo2,
  Ruler,
  ScanLine,
  Sofa,
  Sparkles,
  Square,
  Type,
  Undo2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CATALOG,
  PAINT_SWATCHES,
  FLOOR_FINISHES,
  buildTemplate,
  estimateCost,
  formatArea,
  formatLakhCrore,
  furnishPlan,
  polygonArea,
  templateInputs,
  uid,
  type FurnitureInst,
  type RoomType,
  type PlanDocument,
} from '@aih/shared';
import { Badge, Button, GlassCard, Input, Select } from '@/components/ui';
import { autosaveProject, createProject } from '@/features/projects/projectApi';
import { AiPlanModal } from '@/features/floorplan2d/AiPlanModal';
import { BlueprintModal } from '@/features/floorplan2d/BlueprintModal';
import { PlanCanvas2D, type EditorTool } from '@/features/floorplan2d/PlanCanvas2D';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';

const TOOLS: { id: EditorTool; label: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Select', icon: <MousePointer className="w-4 h-4" /> },
  { id: 'wall', label: 'Wall', icon: <Maximize2 className="w-4 h-4" /> },
  { id: 'room', label: 'Room', icon: <Square className="w-4 h-4" /> },
  { id: 'door', label: 'Door', icon: <DoorOpen className="w-4 h-4" /> },
  { id: 'window', label: 'Window', icon: <Layers className="w-4 h-4" /> },
  { id: 'stair', label: 'Stairs', icon: <ArrowUpRight className="w-4 h-4" /> },
  { id: 'column', label: 'Column', icon: <Columns className="w-4 h-4" /> },
  { id: 'dimension', label: 'Measure', icon: <Ruler className="w-4 h-4" /> },
  { id: 'label', label: 'Text', icon: <Type className="w-4 h-4" /> },
  { id: 'eraser', label: 'Erase', icon: <Eraser className="w-4 h-4" /> },
];

export function EditorPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const units = useUiStore((s) => s.units);

  const plan = usePlanStore((s) => s.plan);
  const projectId = usePlanStore((s) => s.projectId);
  const projectName = usePlanStore((s) => s.projectName);
  const dirty = usePlanStore((s) => s.dirty);
  const saving = usePlanStore((s) => s.saving);
  const activeFloor = usePlanStore((s) => s.activeFloor);
  const selectedRoomId = usePlanStore((s) => s.selectedRoomId);
  const selectedWallId = usePlanStore((s) => s.selectedWallId);
  const selectedFurnitureId = usePlanStore((s) => s.selectedFurnitureId);

  const setPlan = usePlanStore((s) => s.setPlan);
  const loadPlan = usePlanStore((s) => s.loadPlan);
  const undo = usePlanStore((s) => s.undo);
  const redo = usePlanStore((s) => s.redo);
  const setSaving = usePlanStore((s) => s.setSaving);
  const markSaved = usePlanStore((s) => s.markSaved);
  const setActiveFloor = usePlanStore((s) => s.setActiveFloor);
  const selectRoom = usePlanStore((s) => s.selectRoom);
  const selectWall = usePlanStore((s) => s.selectWall);
  const selectFurniture = usePlanStore((s) => s.selectFurniture);

  const [tool, setTool] = useState<EditorTool>('select');
  const [roomType, setRoomType] = useState<RoomType>('bedroom');
  const [snapGrid, setSnapGrid] = useState(true);
  const [orthoLock, setOrthoLock] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [aiOpen, setAiOpen] = useState(false);
  const [bpOpen, setBpOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [traceLayer, setTraceLayer] = useState<{
    url: string;
    widthM: number;
    depthM: number;
    opacity: number;
  } | null>(null);

  // Create a project when applying a blueprint for the first time.
  async function applyBlueprintPlan(next: PlanDocument) {
    try {
      if (!projectId) {
        const created = await createProject(
          {
            name: next.name || projectName || 'AI Future Home',
            plan: next,
            tags: ['blueprint'],
          },
          !user,
        );

        loadPlan(created.plan, created.id, created.name);
        toast.success('Blueprint project created and saved!');
      } else {
        setPlan(next);
        toast.success('Blueprint applied! Autosave started.');
      }
    } catch (error) {
      console.error('Blueprint project save failed:', error);
      toast.error('Could not save the blueprint project.');
    }
  }

  // Keyboard Undo/Redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Debounced autosave
  useEffect(() => {
    if (!dirty || !projectId) return;

    const id = window.setTimeout(async () => {
      setSaving(true);

      try {
        await autosaveProject(projectId, { plan, name: projectName }, !user);
        markSaved();
      } catch (error) {
        console.error('Autosave failed:', error);
        setSaving(false);
        toast.error('Autosave failed. Please try again.');
      }
    }, 1800);

    return () => window.clearTimeout(id);
  }, [dirty, projectId, plan, projectName, user, setSaving, markSaved]);

  const cost = useMemo(() => estimateCost(plan), [plan]);
  const selectedRoom = plan.rooms.find((r) => r.id === selectedRoomId);
  const selectedWall = plan.walls.find((w) => w.id === selectedWallId);
  const selectedFurniture = plan.furniture.find((f) => f.id === selectedFurnitureId);

  function addCatalogItem(sku: string) {
    const cat = CATALOG.find((c) => c.sku === sku);
    if (!cat) return;

    const floorSpec = plan.floors.find((f) => f.level === activeFloor);

    const inst: FurnitureInst = {
      id: uid('fur'),
      catalogId: cat.sku,
      name: cat.name,
      category: cat.category,
      procedural: cat.procedural,
      floor: activeFloor,
      position: {
        x: plan.plot.width / 2,
        y: floorSpec?.elevation ?? activeFloor * 3,
        z: plan.plot.depth / 2,
      },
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
    toast.success(`Placed ${cat.name}`);
  }

  function addFloorLevel() {
    const nextLevel = plan.floors.length;
    if (nextLevel > 3) return toast.error('Maximum 4 floors');

    setPlan({
      ...plan,
      floors: [
        ...plan.floors,
        {
          level: nextLevel,
          name: `Level ${nextLevel + 1}`,
          elevation: nextLevel * 3,
          height: 3,
        },
      ],
    });

    setActiveFloor(nextLevel);
  }

  return (
    <div className="flex-1 flex flex-col">
      {/* Top Editor Ribbon */}
      <div className="glass border-x-0 border-t-0 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-semibold text-foam">{projectName}</span>

          <Badge tone={saving ? 'gold' : dirty ? 'muted' : 'ok'}>
            {saving ? 'Saving...' : dirty ? 'Unsaved' : projectId ? 'Autosaved' : 'Local Studio'}
          </Badge>

          <div className="flex items-center gap-1 ml-2">
            {plan.floors.map((f) => (
              <button
                key={f.level}
                type="button"
                onClick={() => setActiveFloor(f.level)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                  activeFloor === f.level
                    ? 'bg-[#E8B86D] text-[#070B14]'
                    : 'bg-white/5 text-mute hover:text-foam'
                }`}
              >
                {f.name}
              </button>
            ))}

            <button
              type="button"
              onClick={addFloorLevel}
              className="p-1.5 rounded-lg bg-white/5 text-mute hover:text-gold"
              title="Add floor"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={t('editor.templates')}
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              setPlan(buildTemplate(e.target.value));
              toast.success('Loaded template');
            }}
            className="h-8 py-0 text-xs w-36"
          >
            <option value="">{t('editor.templates')}...</option>
            {templateInputs().map((tpl) => (
              <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
            ))}
          </Select>

          <Button size="sm" variant="glass" onClick={undo} title={t('editor.undo')} icon={<Undo2 className="w-3.5 h-3.5" />} />
          <Button size="sm" variant="glass" onClick={redo} title={t('editor.redo')} icon={<Redo2 className="w-3.5 h-3.5" />} />

          <Button
            size="sm"
            variant="glass"
            onClick={() => setBpOpen(true)}
            icon={<ScanLine className="w-3.5 h-3.5 text-teal" />}
          >
            Sketch
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAiOpen(true)}
            icon={<Sparkles className="w-3.5 h-3.5" />}
          >
            {t('editor.ai')}
          </Button>

          <Button
            size="sm"
            variant="glass"
            onClick={() => {
              setPlan(furnishPlan({ ...plan, furniture: [] }));
              toast.success('Auto-furnished rooms');
            }}
            icon={<Wand2 className="w-3.5 h-3.5 text-gold" />}
          >
            {t('editor.furnish')}
          </Button>

          <Button
            size="sm"
            variant={catalogOpen ? 'secondary' : 'glass'}
            onClick={() => setCatalogOpen((v) => !v)}
            icon={<Sofa className="w-3.5 h-3.5" />}
          >
            Catalog
          </Button>

          <Button
            size="sm"
            variant="primary"
            onClick={() => navigate('/viewer')}
            icon={<Box className="w-3.5 h-3.5" />}
          >
            {t('editor.generate')}
          </Button>
        </div>
      </div>

      {/* Main CAD Workspace */}
      <div className="flex-1 grid lg:grid-cols-[200px_1fr_290px] min-h-[580px]">
        {/* Left Tool Rail */}
        <aside className="border-r border-line p-3 space-y-4 bg-white/[0.02]">
          <div className="grid grid-cols-2 gap-1.5">
            {TOOLS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl p-2 text-[11px] font-medium transition ${
                  tool === item.id
                    ? 'bg-[#E8B86D] text-[#070B14]'
                    : 'bg-white/5 text-mute hover:text-foam'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {tool === 'room' && (
            <Select label="Room Type" value={roomType} onChange={(e) => setRoomType(e.target.value as RoomType)}>
              <option value="living">Living</option>
              <option value="bedroom">Bedroom</option>
              <option value="kitchen">Kitchen</option>
              <option value="bathroom">Bathroom</option>
              <option value="dining">Dining</option>
              <option value="study">Study</option>
              <option value="pooja">Pooja</option>
              <option value="balcony">Balcony</option>
              <option value="utility">Utility</option>
              <option value="corridor">Corridor</option>
              <option value="garage">Garage</option>
            </Select>
          )}

          <div className="space-y-2 pt-2 border-t border-line text-xs">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-mute">Snap Grid (0.25m)</span>
              <input
                type="checkbox"
                checked={snapGrid}
                onChange={(e) => setSnapGrid(e.target.checked)}
                className="accent-[#E8B86D]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-mute">Ortho Lock</span>
              <input
                type="checkbox"
                checked={orthoLock}
                onChange={(e) => setOrthoLock(e.target.checked)}
                className="accent-[#2EE6D6]"
              />
            </label>

            <div className="flex items-center gap-1 pt-1">
              <Button
                size="sm"
                variant="glass"
                className="flex-1"
                onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))}
                icon={<ZoomOut className="w-3.5 h-3.5" />}
              />
              <Button
                size="sm"
                variant="glass"
                className="flex-1"
                onClick={() => setZoom((z) => Math.min(2.6, z + 0.15))}
                icon={<ZoomIn className="w-3.5 h-3.5" />}
              />
            </div>

            {traceLayer && (
              <div className="space-y-1 pt-2 border-t border-line">
                <p className="text-gold font-medium">Trace Opacity</p>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={traceLayer.opacity}
                  onChange={(e) => setTraceLayer({ ...traceLayer, opacity: Number(e.target.value) })}
                  className="w-full accent-[#2EE6D6]"
                />
                <button
                  type="button"
                  onClick={() => setTraceLayer(null)}
                  className="text-[#ff8b7a] hover:underline"
                >
                  Remove trace
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Center Canvas + Optional Catalog Drop Drawer */}
        <div className="relative flex flex-col">
          <PlanCanvas2D
            plan={plan}
            activeFloor={activeFloor}
            tool={tool}
            roomType={roomType}
            snapGrid={snapGrid}
            orthoLock={orthoLock}
            zoom={zoom}
            selectedRoomId={selectedRoomId}
            selectedWallId={selectedWallId}
            selectedFurnitureId={selectedFurnitureId}
            traceLayer={traceLayer}
            onSelectRoom={selectRoom}
            onSelectWall={selectWall}
            onSelectFurniture={selectFurniture}
            onUpdatePlan={setPlan}
            onZoomChange={setZoom}
          />

          {catalogOpen && (
            <div className="border-t border-line glass p-3 max-h-48 overflow-y-auto">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-gold">Click item to drop onto active floor</span>
                <button
                  type="button"
                  onClick={() => setCatalogOpen(false)}
                  className="text-xs text-mute hover:text-foam"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {CATALOG.slice(0, 24).map((c) => (
                  <button
                    key={c.sku}
                    type="button"
                    onClick={() => addCatalogItem(c.sku)}
                    className="rounded-xl border border-line bg-white/5 p-2 text-left hover:border-teal transition"
                  >
                    <p className="text-xs font-medium text-foam truncate">{c.name}</p>
                    <p className="text-[10px] text-gold">{formatLakhCrore(c.price)}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Inspector Panel */}
        <aside className="border-l border-line p-4 space-y-4 bg-white/[0.02] overflow-y-auto">
          <GlassCard padding="sm" className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-mute">Live Estimate</p>
            <p className="font-display text-xl font-bold text-gold">{formatLakhCrore(cost.total)}</p>
            <p className="text-xs text-mute">
              {formatArea(cost.builtUpSqm, units)} · {plan.rooms.length} rooms · {plan.furniture.length} items
            </p>
          </GlassCard>

          {selectedRoom && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-teal">Selected Room</h3>

              <Input
                label="Room Name"
                value={selectedRoom.name}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    rooms: plan.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, name: e.target.value } : r,
                    ),
                  })
                }
              />

              <Select
                label="Floor Material"
                value={selectedRoom.materials.floor}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    rooms: plan.rooms.map((r) =>
                      r.id === selectedRoom.id
                        ? { ...r, materials: { ...r.materials, floor: e.target.value } }
                        : r,
                    ),
                  })
                }
              >
                {FLOOR_FINISHES.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </Select>

              <div className="space-y-1">
                <span className="text-xs text-mute">Wall Paint</span>
                <div className="flex flex-wrap gap-1.5">
                  {PAINT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      onClick={() =>
                        setPlan({
                          ...plan,
                          rooms: plan.rooms.map((r) =>
                            r.id === selectedRoom.id
                              ? { ...r, materials: { ...r.materials, wall: sw.hex } }
                              : r,
                          ),
                        })
                      }
                      className="w-6 h-6 rounded-full border border-white/25"
                      style={{ backgroundColor: sw.hex }}
                    />
                  ))}
                </div>
              </div>

              <p className="text-xs text-mute">
                Area: {formatArea(polygonArea(selectedRoom.polygon), units)}
              </p>
            </div>
          )}

          {selectedWall && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-teal">Selected Wall</h3>

              <Input
                label="Thickness (m)"
                type="number"
                step={0.02}
                min={0.08}
                max={0.45}
                value={selectedWall.thickness}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    walls: plan.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, thickness: Number(e.target.value) } : w,
                    ),
                  })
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
                  setPlan({
                    ...plan,
                    walls: plan.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, height: Number(e.target.value) } : w,
                    ),
                  })
                }
              />
            </div>
          )}

          {selectedFurniture && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-teal">{selectedFurniture.name}</h3>

              <Input
                label="Rotation (deg)"
                type="number"
                step={15}
                value={Math.round((selectedFurniture.rotation * 180) / Math.PI)}
                onChange={(e) =>
                  setPlan({
                    ...plan,
                    furniture: plan.furniture.map((f) =>
                      f.id === selectedFurniture.id
                        ? { ...f, rotation: (Number(e.target.value) * Math.PI) / 180 }
                        : f,
                    ),
                  })
                }
              />

              <Button
                size="sm"
                variant="danger"
                className="w-full"
                onClick={() => {
                  setPlan({
                    ...plan,
                    furniture: plan.furniture.filter((f) => f.id !== selectedFurniture.id),
                  });
                  selectFurniture(null);
                }}
              >
                Delete Item
              </Button>
            </div>
          )}

          {!selectedRoom && !selectedWall && !selectedFurniture && (
            <div className="text-xs text-mute space-y-2">
              <p className="font-medium text-foam">Quick Tips</p>
              <p>• Use Select to drag furniture or click any room/wall to edit properties.</p>
              <p>• Use Room or Wall tool to draw new spaces; walls & doors auto-connect.</p>
              <p>• Click Generate 3D anytime for live 3D inspection.</p>
            </div>
          )}
        </aside>
      </div>

      <AiPlanModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onApply={(next) => setPlan(next)}
      />

      <BlueprintModal
        open={bpOpen}
        onClose={() => setBpOpen(false)}
        currentPlan={plan}
        onApplyPlan={applyBlueprintPlan}
        onAttachTrace={setTraceLayer}
      />
    </div>
  );
}