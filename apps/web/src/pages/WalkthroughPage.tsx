import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  HelpCircle,
  Lightbulb,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Move,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Scale,
  SkipForward,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CATALOG,
  FLOOR_FINISHES,
  PAINT_SWATCHES,
  estimateCost,
  formatArea,
  formatLakhCrore,
  polygonArea,
  uid,
  type FurnitureInst,
  type Room,
} from '@aih/shared';
import { Badge, Button, GlassCard } from '@/components/ui';
import { playDoor } from '@/lib/sound';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';
import { useAuthStore } from '@/store/authStore';
import { autosaveProject, createProject } from '@/features/projects/projectApi';
import { Minimap } from '@/features/walkthrough/Minimap';
import { WalkthroughScene, type PeerAvatar } from '@/features/walkthrough/WalkthroughScene';
import { findRoomRoute, getFloorSpec, roomInteriorPoint, validateFurniturePlacement } from '@/features/walkthrough/collision';
import { getRoomPlacementSuggestions, getThemeFurniture, WALKTHROUGH_THEMES } from '@/features/walkthrough/design';

export function WalkthroughPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const projectId = usePlanStore((s) => s.projectId);
  const setProjectMeta = usePlanStore((s) => s.setProjectMeta);
  const dirty = usePlanStore((s) => s.dirty);
  const saving = usePlanStore((s) => s.saving);
  const lastSavedAt = usePlanStore((s) => s.lastSavedAt);
  const setSaving = usePlanStore((s) => s.setSaving);
  const markSaved = usePlanStore((s) => s.markSaved);
  const selectedRoomId = usePlanStore((s) => s.selectedRoomId);
  const selectedWallId = usePlanStore((s) => s.selectedWallId);
  const selectedFurnitureId = usePlanStore((s) => s.selectedFurnitureId);
  const selectRoom = usePlanStore((s) => s.selectRoom);
  const selectWall = usePlanStore((s) => s.selectWall);
  const selectFurniture = usePlanStore((s) => s.selectFurniture);
  const activeFloor = usePlanStore((s) => s.activeFloor);
  const setActiveFloor = usePlanStore((s) => s.setActiveFloor);
  const undo = usePlanStore((s) => s.undo);
  const redo = usePlanStore((s) => s.redo);
  const canUndo = usePlanStore((s) => s.past.length > 0);
  const canRedo = usePlanStore((s) => s.future.length > 0);
  const guest = useAuthStore((s) => s.guest);
  const graphics = useUiStore((s) => s.graphics);
  const lang = useUiStore((s) => s.lang);
  const units = useUiStore((s) => s.units);

  const stageRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const initialFurniture = useRef<Map<string, FurnitureInst>>(new Map());
  const saveRef = useRef<Promise<void> | null>(null);
  const saveFunctionRef = useRef<() => Promise<void>>(async () => undefined);
  const lightingFrame = useRef<number | null>(null);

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
  const buildWheelRef = useRef(buildWheel);
  buildWheelRef.current = buildWheel;
  const [touchPad, setTouchPad] = useState(() => typeof window !== 'undefined' && 'ontouchstart' in window);
  const [joyMove, setJoyMove] = useState({ x: 0, y: 0 });
  const [joyLook, setJoyLook] = useState({ x: 0, y: 0 });
  const [tourActive, setTourActive] = useState(false);
  const [tourPaused, setTourPaused] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [coTourRoom, setCoTourRoom] = useState('');
  const [coTourPrompt, setCoTourPrompt] = useState(false);
  const [coTourInput, setCoTourInput] = useState('');
  const [peers, setPeers] = useState<PeerAvatar[]>([]);
  const [moveSpeed, setMoveSpeed] = useState(1.0);
  const [mouseSensitivity, setMouseSensitivity] = useState(1.0);
  const [resetCounter, setResetCounter] = useState(0);
  const [showGuide, setShowGuide] = useState(true);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [mode, setMode] = useState<'walk' | 'edit' | 'paint'>('walk');
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [snapGrid, setSnapGrid] = useState(0.25);
  const [panelsOpen, setPanelsOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [teleportRoomId, setTeleportRoomId] = useState<string | null>(null);
  const [destinationRoomId, setDestinationRoomId] = useState('');
  const [themeId, setThemeId] = useState('modern');
  const [previewThemeId, setPreviewThemeId] = useState<string | null>(null);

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
  const selectedFurniture = plan.furniture.find((item) => item.id === selectedFurnitureId) ?? null;
  const selectedRoom = plan.rooms.find((room) => room.id === selectedRoomId) ?? hud.room;
  const selectedWall = plan.walls.find((wall) => wall.id === selectedWallId) ?? null;
  const previewTheme = WALKTHROUGH_THEMES.find((theme) => theme.id === previewThemeId) ?? null;
  const roomSuggestions = useMemo(
    () => selectedRoom ? getRoomPlacementSuggestions(plan, selectedRoom.id) : [],
    [plan, selectedRoom],
  );
  const invalidFurnitureIds = useMemo(() => {
    const invalid = new Set<string>();
    for (const item of plan.furniture) {
      const result = validateFurniturePlacement(plan, item.id, {
        position: item.position,
        rotation: item.rotation,
        scale: item.scale,
      }, 0);
      if (!result.valid) invalid.add(item.id);
    }
    return invalid;
  }, [plan]);
  const route = useMemo(() => {
    const destination = plan.rooms.find((room) => room.id === destinationRoomId);
    return hud.room && destination ? findRoomRoute(plan, hud.room.id, destination.id) : null;
  }, [plan, hud.room, destinationRoomId]);
  const directionHint = useMemo(() => {
    if (!route || route.length < 2) return '';
    const from = plan.rooms.find((room) => room.id === route[0]);
    const next = plan.rooms.find((room) => room.id === route[1]);
    if (!from || !next) return '';
    const a = roomInteriorPoint(from);
    const b = roomInteriorPoint(next);
    const desiredYaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    const relative = Math.atan2(Math.sin(desiredYaw - hud.yaw), Math.cos(desiredYaw - hud.yaw));
    if (Math.abs(relative) < Math.PI / 4) return `Move forward through ${next.name}.`;
    return relative > 0 ? `Turn left toward ${next.name}.` : `Turn right toward ${next.name}.`;
  }, [route, plan.rooms, hud.yaw]);

  useEffect(() => {
    initialFurniture.current = new Map(planRef.current.furniture.map((item) => [item.id, structuredClone(item)]));
  }, [plan.id]);

  const saveCurrentPlan = useCallback(async () => {
    if (saveRef.current) return saveRef.current;
    const snapshot = usePlanStore.getState().plan;
    const currentId = usePlanStore.getState().projectId;
    const name = usePlanStore.getState().projectName;
    const isGuest = useAuthStore.getState().guest;
    setSaveError('');
    usePlanStore.getState().setSaving(true);
    const operation = (async () => {
      let saveLatestAgain = false;
      try {
        let id = currentId;
        if (!id) {
          const created = await createProject({ name, plan: snapshot }, isGuest);
          id = created.id;
          setProjectMeta(id, created.name);
        } else {
          await autosaveProject(id, { plan: snapshot, name }, isGuest);
        }
        const latest = usePlanStore.getState();
        if (latest.plan === snapshot && latest.projectId === id) markSaved();
        else {
          setSaving(false);
          saveLatestAgain = true;
        }
      } catch (error) {
        setSaving(false);
        setSaveError(error instanceof Error ? error.message : 'Save failed. Your edits are still on this device.');
      } finally {
        saveRef.current = null;
        if (saveLatestAgain) window.setTimeout(() => void saveFunctionRef.current(), 0);
      }
    })();
    saveRef.current = operation;
    return operation;
  }, [markSaved, setProjectMeta, setSaving]);
  saveFunctionRef.current = saveCurrentPlan;

  useEffect(() => {
    if (!dirty) return;
    const timeout = window.setTimeout(() => void saveFunctionRef.current(), 1600);
    return () => window.clearTimeout(timeout);
  }, [dirty, plan, projectId]);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!usePlanStore.getState().dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => () => {
    if (lightingFrame.current !== null) cancelAnimationFrame(lightingFrame.current);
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

  function setWalkMode(nextMode: 'walk' | 'edit' | 'paint') {
    if (nextMode !== 'walk') document.exitPointerLock?.();
    if (nextMode !== 'walk') {
      setTourActive(false);
      setTourPaused(false);
    }
    if (nextMode !== 'paint') setBuildWheel(false);
    setMode(nextMode);
  }

  function handleFurnitureTransform(id: string, position: { x: number; y: number; z: number }, rotation: number, scale: { x: number; y: number; z: number }): boolean {
    const item = plan.furniture.find((furniture) => furniture.id === id);
    if (!item) return false;
    const result = validateFurniturePlacement(plan, id, {
      position: { ...position, y: getFloorSpec(plan, item.floor).elevation },
      rotation,
      scale,
    }, snapGrid);
    if (!result.valid) {
      toast.error(`Placement blocked: ${result.reason?.replace('-', ' ') ?? 'invalid transform'}`);
      return false;
    }
    setPlan({
      ...plan,
      furniture: plan.furniture.map((furniture) => furniture.id === id
        ? { ...furniture, position: result.transform.position, rotation: result.transform.rotation, scale: result.transform.scale, roomId: result.roomId }
        : furniture),
    });
    return true;
  }

  function moveSelectedFurniture(dx: number, dz: number, rotationDelta = 0) {
    if (!selectedFurniture) return;
    handleFurnitureTransform(
      selectedFurniture.id,
      { ...selectedFurniture.position, x: selectedFurniture.position.x + dx, z: selectedFurniture.position.z + dz },
      selectedFurniture.rotation + rotationDelta,
      selectedFurniture.scale,
    );
  }
  const moveSelectedFurnitureRef = useRef(moveSelectedFurniture);
  moveSelectedFurnitureRef.current = moveSelectedFurniture;

  function updateRoomFinish(patch: Partial<Room['materials']>) {
    if (!selectedRoom) return;
    setPlan({
      ...plan,
      rooms: plan.rooms.map((room) => room.id === selectedRoom.id ? { ...room, materials: { ...room.materials, ...patch } } : room),
    });
  }

  function applyWallPaint(color: string) {
    const roomIds = selectedWall?.roomIds ?? (selectedRoom ? [selectedRoom.id] : []);
    if (!roomIds.length) return;
    const targets = new Set(roomIds);
    setPlan({
      ...plan,
      rooms: plan.rooms.map((room) => targets.has(room.id)
        ? { ...room, materials: { ...room.materials, wall: color } }
        : room),
    });
  }

  function updateFurniture(patch: Partial<FurnitureInst>) {
    if (!selectedFurniture) return;
    const replacement = { ...selectedFurniture, ...patch };
    const candidatePlan = { ...plan, furniture: plan.furniture.map((item) => item.id === selectedFurniture.id ? replacement : item) };
    const validation = validateFurniturePlacement(candidatePlan, selectedFurniture.id, {
      position: replacement.position,
      rotation: replacement.rotation,
      scale: replacement.scale,
    }, 0);
    if (!validation.valid) {
      toast.error(`That size or material change is blocked by ${validation.reason?.replace('-', ' ') ?? 'the room layout'}.`);
      return;
    }
    setPlan(candidatePlan);
  }

  function resizeSelectedFurniture(key: 'w' | 'd' | 'h', value: number) {
    if (!selectedFurniture || !Number.isFinite(value)) return;
    const limits = key === 'h' ? [0.2, 3.2] : [0.25, 4.5];
    const replacement = {
      ...selectedFurniture,
      dimensions: { ...selectedFurniture.dimensions, [key]: Math.max(limits[0], Math.min(limits[1], value)) },
    };
    const candidatePlan = { ...plan, furniture: plan.furniture.map((item) => item.id === selectedFurniture.id ? replacement : item) };
    const validation = validateFurniturePlacement(candidatePlan, selectedFurniture.id, {
      position: replacement.position,
      rotation: replacement.rotation,
      scale: replacement.scale,
    }, 0);
    if (!validation.valid) {
      toast.error(`Resize blocked by ${validation.reason?.replace('-', ' ') ?? 'the room layout'}.`);
      return;
    }
    setPlan(candidatePlan);
  }

  function duplicateSelectedFurniture() {
    if (!selectedFurniture) return;
    const copy: FurnitureInst = {
      ...structuredClone(selectedFurniture),
      id: uid('furniture'),
      position: { ...selectedFurniture.position, x: selectedFurniture.position.x + 0.8, z: selectedFurniture.position.z + 0.8 },
    };
    const candidatePlan = { ...plan, furniture: [...plan.furniture, copy] };
    const validation = validateFurniturePlacement(candidatePlan, copy.id, {
      position: copy.position,
      rotation: copy.rotation,
      scale: copy.scale,
    }, snapGrid);
    if (!validation.valid) {
      toast.error(`Cannot duplicate here: ${validation.reason?.replace('-', ' ') ?? 'invalid placement'}.`);
      return;
    }
    setPlan({
      ...candidatePlan,
      furniture: candidatePlan.furniture.map((item) => item.id === copy.id
        ? { ...item, position: validation.transform.position, roomId: validation.roomId }
        : item),
    });
    selectFurniture(copy.id);
  }

  function deleteSelectedFurniture() {
    if (!selectedFurniture) return;
    setPlan({ ...plan, furniture: plan.furniture.filter((item) => item.id !== selectedFurniture.id) });
    selectFurniture(null);
  }

  function resetSelectedFurniture() {
    if (!selectedFurniture) return;
    const initial = initialFurniture.current.get(selectedFurniture.id);
    if (!initial) {
      toast.error('No starting position is available for this item.');
      return;
    }
    const candidatePlan = { ...plan, furniture: plan.furniture.map((item) => item.id === initial.id ? initial : item) };
    const validation = validateFurniturePlacement(candidatePlan, initial.id, {
      position: initial.position,
      rotation: initial.rotation,
      scale: initial.scale,
    }, 0);
    if (!validation.valid) {
      toast.error('The original placement is no longer free.');
      return;
    }
    setPlan(candidatePlan);
  }

  function replaceSelectedFurniture(sku: string) {
    if (!selectedFurniture) return;
    const catalogItem = CATALOG.find((item) => item.sku === sku);
    if (!catalogItem) return;
    const replacement: FurnitureInst = {
      ...selectedFurniture,
      catalogId: catalogItem.sku,
      name: catalogItem.name,
      category: catalogItem.category,
      procedural: catalogItem.procedural,
      dimensions: catalogItem.dimensions,
      material: catalogItem.materials[0] ?? 'default',
      color: catalogItem.color,
      price: catalogItem.price,
    };
    const candidatePlan = { ...plan, furniture: plan.furniture.map((item) => item.id === replacement.id ? replacement : item) };
    const validation = validateFurniturePlacement(candidatePlan, replacement.id, {
      position: replacement.position,
      rotation: replacement.rotation,
      scale: replacement.scale,
    }, 0);
    if (!validation.valid) {
      toast.error(`Replacement does not fit: ${validation.reason?.replace('-', ' ') ?? 'invalid placement'}.`);
      return;
    }
    setPlan(candidatePlan);
  }

  function applyTheme(themeIdToApply: string) {
    if (!selectedRoom) return;
    const theme = WALKTHROUGH_THEMES.find((item) => item.id === themeIdToApply);
    if (!theme) return;
    setPlan({
      ...plan,
      rooms: plan.rooms.map((room) => room.id === selectedRoom.id
        ? { ...room, materials: { wall: theme.wall, ceiling: theme.ceiling, floor: theme.floor } }
        : room),
      furniture: plan.furniture.map((item) => item.roomId === selectedRoom.id
        ? { ...item, color: theme.furnitureColor, material: theme.furnitureMaterial }
        : item),
      lights: plan.lights.map((light) => light.roomId === selectedRoom.id
        ? { ...light, color: '#FFE4B8', intensity: Math.max(2, light.intensity) }
        : light),
    });
    transitionHour(theme.hour);
    setPreviewThemeId(null);
    toast.success(`${theme.label} palette applied to ${selectedRoom.name}.`);
  }

  function teleportToRoom(roomId: string) {
    const room = plan.rooms.find((item) => item.id === roomId);
    if (!room) return;
    document.exitPointerLock?.();
    setActiveFloor(room.floor);
    setTeleportRoomId(room.id);
    selectRoom(room.id);
  }

  // Hotkeys: E interact, F flashlight, Tab minimap, B build wheel, P photo mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (mode === 'edit' && selectedFurnitureId) {
        if (e.code === 'KeyQ') {
          e.preventDefault();
          moveSelectedFurnitureRef.current(0, 0, -Math.PI / 12);
          return;
        }
        if (e.code === 'KeyE') {
          e.preventDefault();
          moveSelectedFurnitureRef.current(0, 0, Math.PI / 12);
          return;
        }
        const step = e.shiftKey ? 0.5 : 0.1;
        const nudges: Record<string, [number, number]> = {
          ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0],
        };
        if (nudges[e.code]) {
          e.preventDefault();
          moveSelectedFurnitureRef.current(...nudges[e.code]);
          return;
        }
      }
      if (mode === 'walk' && e.code === 'KeyE' && hud.nearDoorId) {
        toggleDoor(hud.nearDoorId);
      } else if (mode === 'walk' && e.code === 'KeyF') {
        setFlashlight((v) => !v);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setShowMinimap((v) => !v);
      } else if (e.code === 'KeyB') {
        document.exitPointerLock?.();
        const open = !buildWheelRef.current;
        setBuildWheel(open);
        setWalkMode(open ? 'paint' : 'walk');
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
  }, [hud.nearDoorId, mode, selectedFurnitureId]);

  function capturePhoto() {
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${plan.name.replace(/\s+/g, '-')}-walkthrough.png`;
    a.click();
    toast.success('Walkthrough snapshot saved');
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      toast.error('Fullscreen is not available in this browser.');
    }
  }

  function transitionHour(targetHour: number) {
    if (lightingFrame.current !== null) cancelAnimationFrame(lightingFrame.current);
    const from = hour;
    const started = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 700);
      const eased = progress * progress * (3 - 2 * progress);
      setHour(from + (targetHour - from) * eased);
      if (progress < 1) lightingFrame.current = requestAnimationFrame(tick);
      else lightingFrame.current = null;
    };
    lightingFrame.current = requestAnimationFrame(tick);
  }

  function joinCoTour(code: string) {
    const room = code.trim();
    if (!room) return;
    const url = import.meta.env.VITE_API_URL || window.location.origin;
    const sock = io(url, { withCredentials: true });
    socketRef.current = sock;
    setCoTourRoom(room);
    setCoTourPrompt(false);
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
          if (mode !== 'walk' || buildWheel || photoMode || tourActive) return;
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
            moveSpeed={moveSpeed}
            mouseSensitivity={mouseSensitivity}
            resetCounter={resetCounter}
            joyMove={joyMove}
            joyLook={joyLook}
            tourActive={tourActive}
            tourPaused={tourPaused}
            tourIndex={tourIndex}
            mode={mode}
            activeFloor={activeFloor}
            teleportRoomId={teleportRoomId}
            peers={peers}
            fov={fov}
            onHudUpdate={(nextHud) => {
              setHud(nextHud);
              if (mode === 'paint' && nextHud.room && usePlanStore.getState().selectedRoomId !== nextHud.room.id) {
                selectRoom(nextHud.room.id);
              }
            }}
            onPointerLockChange={setPointerLocked}
            onPoseEmit={(pose) => {
              if (coTourRoom && socketRef.current) {
                socketRef.current.emit('tour:pose', { room: coTourRoom, name: 'Designer', ...pose });
              }
            }}
            onTourNext={setTourIndex}
            onSelectFurniture={mode === 'edit' ? selectFurniture : undefined}
            onSelectRoom={mode === 'paint' ? selectRoom : undefined}
            onSelectWall={mode === 'paint' ? selectWall : undefined}
            selectedFurnitureId={mode === 'edit' ? selectedFurnitureId : null}
            selectedRoomId={mode === 'paint' ? selectedRoomId : null}
            selectedWallId={mode === 'paint' ? selectedWallId : null}
            collidingIds={invalidFurnitureIds}
            transformMode={transformMode}
            transformSnap={snapGrid}
            onTransformFurniture={handleFurnitureTransform}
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
          <Button size="sm" variant={mode === 'walk' ? 'glass' : 'secondary'} onClick={() => setWalkMode('walk')} icon={<Play className="w-3.5 h-3.5" />} title="Walk mode">
            Walk
          </Button>
          <Button size="sm" variant={mode === 'edit' ? 'secondary' : 'glass'} onClick={() => setWalkMode(mode === 'edit' ? 'walk' : 'edit')} icon={<Move className="w-3.5 h-3.5" />} title="Select and transform furniture">
            Furniture Edit
          </Button>
          <Button size="sm" variant={mode === 'paint' ? 'secondary' : 'glass'} onClick={() => setWalkMode(mode === 'paint' ? 'walk' : 'paint')} icon={<Paintbrush className="w-3.5 h-3.5" />} title="Select a room and customize finishes">
            Paint
          </Button>
          <Button size="sm" variant={buildWheel ? 'secondary' : 'glass'} onClick={() => { const open = !buildWheel; setBuildWheel(open); setWalkMode(open ? 'paint' : 'walk'); }} icon={<Paintbrush className="w-3.5 h-3.5" />}>
            Quick Paint (B)
          </Button>
          <Button size="sm" variant="glass" onClick={undo} disabled={!canUndo} title="Undo walkthrough edit">Undo</Button>
          <Button size="sm" variant="glass" onClick={redo} disabled={!canRedo} title="Redo walkthrough edit">Redo</Button>
          <Button size="sm" variant={dirty || (!projectId && !lastSavedAt) ? 'primary' : 'glass'} onClick={() => void saveCurrentPlan()} loading={saving} icon={<Save className="w-3.5 h-3.5" />} title={saveError || (lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Save project')}>
            {saveError ? 'Retry Save' : dirty || (!projectId && !lastSavedAt) ? 'Save' : 'Saved'}
          </Button>
          <Button size="sm" variant="glass" onClick={() => void toggleFullscreen()} icon={fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} />
          <Button size="sm" variant={tourActive ? 'secondary' : 'glass'} disabled={mode !== 'walk'} onClick={() => { setTourActive((v) => !v); setTourPaused(false); }} icon={<Eye className="w-3.5 h-3.5" />}>
            {t('walk.tour')}
          </Button>
          <Button size="sm" variant={photoMode ? 'secondary' : 'glass'} onClick={() => setPhotoMode((v) => !v)} icon={<Camera className="w-3.5 h-3.5" />}>
            {t('walk.photo')}
          </Button>
          <Button size="sm" variant={stereo ? 'secondary' : 'glass'} onClick={() => setStereo((v) => !v)} icon={<Glasses className="w-3.5 h-3.5" />} title="Side-by-side stereo preview (no VR headset required)">
            Stereo
          </Button>
          <Button size="sm" variant={touchPad ? 'secondary' : 'glass'} onClick={() => setTouchPad((v) => !v)} icon={<Gamepad2 className="w-3.5 h-3.5" />} title="Touch Joysticks" />
          <Button size="sm" variant="glass" onClick={() => setShowMinimap((v) => !v)} icon={<MapIcon className="w-3.5 h-3.5" />} title="Minimap (Tab)" />
          <Button size="sm" variant="glass" onClick={() => { setActiveFloor(0); setTeleportRoomId(null); setResetCounter((c) => c + 1); toast.success('Camera reset to the ground-floor entrance'); }} icon={<RotateCcw className="w-3.5 h-3.5" />} title="Reset Camera" />
          <Button size="sm" variant={showGuide ? 'secondary' : 'glass'} onClick={() => setShowGuide((v) => !v)} icon={<HelpCircle className="w-3.5 h-3.5" />} title="Control Guide" />
          <Button size="sm" variant={coTourRoom ? 'secondary' : 'glass'} onClick={() => { setCoTourInput(`tour-${plan.id.slice(0, 6)}`); setCoTourPrompt((v) => !v); }} icon={<Users className="w-3.5 h-3.5" />} title="Co-Tour Room" />
          <Button size="sm" variant="danger" onClick={() => { document.exitPointerLock?.(); navigate('/viewer'); }} icon={<X className="w-3.5 h-3.5" />}>
            Exit
          </Button>
        </div>
      </div>

      {/* On-screen Control Guide & Tuning Panel */}
      {showGuide && !photoMode && (
        <div className="absolute top-36 left-4 z-10 glass rounded-2xl p-3.5 w-64 space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gold">Walkthrough Controls</span>
            <button type="button" onClick={() => setShowGuide(false)} className="text-mute hover:text-foam">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-mute">
            {mode === 'walk'
              ? pointerLocked ? 'Mouse locked — press Esc to release cursor.' : 'Click the scene to look or drag to look around.'
              : mode === 'edit' ? 'Furniture edit is active. Movement keys are disabled.' : 'Paint mode is active. Select a room or wall to edit finishes.'}
          </p>
          <div className="grid grid-cols-2 gap-1 text-foam/90">
            {mode === 'walk' ? <>
              <span><kbd className="font-mono text-teal">WASD / Arrows</kbd> Move</span>
              <span><kbd className="font-mono text-teal">Mouse</kbd> Look</span>
              <span><kbd className="font-mono text-teal">Shift</kbd> Sprint</span>
              <span><kbd className="font-mono text-teal">C</kbd> Crouch</span>
              <span><kbd className="font-mono text-teal">E</kbd> Door</span>
              <span><kbd className="font-mono text-teal">Esc</kbd> Release</span>
            </> : mode === 'edit' ? <>
              <span><kbd className="font-mono text-teal">Click</kbd> Select</span>
              <span><kbd className="font-mono text-teal">Drag gizmo</kbd> Transform</span>
              <span><kbd className="font-mono text-teal">Arrows</kbd> Nudge</span>
              <span><kbd className="font-mono text-teal">Q / E</kbd> Rotate</span>
              <span><kbd className="font-mono text-teal">Shift</kbd> Fine step</span>
              <span><kbd className="font-mono text-teal">Esc</kbd> Unlock</span>
            </> : <>
              <span><kbd className="font-mono text-teal">Click</kbd> Room/Wall</span>
              <span><kbd className="font-mono text-teal">Swatch</kbd> Apply color</span>
            </>}
          </div>
          <label className="block text-mute pt-1 border-t border-line">
            Speed: {moveSpeed.toFixed(1)}x
            <input type="range" min={0.4} max={2.0} step={0.1} value={moveSpeed} onChange={(e) => setMoveSpeed(Number(e.target.value))} className="w-full accent-[#E8B86D]" />
          </label>
          <label className="block text-mute">
            Mouse Sensitivity: {mouseSensitivity.toFixed(1)}x
            <input type="range" min={0.4} max={2.2} step={0.1} value={mouseSensitivity} onChange={(e) => setMouseSensitivity(Number(e.target.value))} className="w-full accent-[#2EE6D6]" />
          </label>
        </div>
      )}

      {panelsOpen && !photoMode && (
        <>
          <aside className="absolute bottom-16 left-4 z-20 w-64 max-h-[46vh] overflow-y-auto glass rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-teal">Explore Rooms</span>
              <span className="text-[10px] text-mute">Floor {activeFloor + 1}</span>
            </div>
            <label className="block text-[11px] text-mute">Floor
              <select value={activeFloor} onChange={(e) => {
                const level = Number(e.target.value);
                const room = plan.rooms.find((item) => item.floor === level);
                setActiveFloor(level);
                if (room) setTeleportRoomId(room.id);
              }} className="mt-1 w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                {plan.floors.map((floor) => <option key={floor.level} value={floor.level}>{floor.name}</option>)}
              </select>
            </label>
            <div>
              <p className="text-[10px] text-mute mb-1">Lighting preset</p>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'Morning', hour: 8 },
                  { label: 'Afternoon', hour: 13 },
                  { label: 'Evening', hour: 17 },
                  { label: 'Night', hour: 21 },
                ].map((preset) => <Button key={preset.label} size="sm" className="!px-1.5" variant="glass" title={preset.label} onClick={() => transitionHour(preset.hour)}>{preset.label}</Button>)}
              </div>
            </div>
            <label className="block text-[11px] text-mute">Destination
              <select value={destinationRoomId} onChange={(e) => setDestinationRoomId(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                <option value="">Choose a room…</option>
                {plan.rooms.map((room) => <option key={room.id} value={room.id}>{room.name} · Floor {room.floor + 1}</option>)}
              </select>
            </label>
            {destinationRoomId && (
              <div className="space-y-2 text-[11px]">
                <p className="text-mute">
                  {route && route.length > 1 ? directionHint : route?.length === 1 ? 'You are already in the destination room.' : 'No connected door route is present in this plan. You can use safe teleport.'}
                </p>
                <p className="text-foam">Destination: {plan.rooms.find((room) => room.id === destinationRoomId)?.name}</p>
                <Button size="sm" variant="glass" className="w-full" onClick={() => teleportToRoom(destinationRoomId)} icon={<MapIcon className="w-3.5 h-3.5" />}>Teleport safely</Button>
              </div>
            )}
            <div className="flex gap-2">
              <Button size="sm" variant="glass" className="flex-1" onClick={() => { setResetCounter((count) => count + 1); toast.success('Camera returned to the entrance.'); }} icon={<RotateCcw className="w-3.5 h-3.5" />}>Reset</Button>
              <Button size="sm" variant="glass" className="flex-1" onClick={() => setPanelsOpen(false)}>Hide</Button>
            </div>
          </aside>

          <aside className="absolute top-36 right-4 z-10 w-72 max-h-[55vh] overflow-y-auto glass rounded-2xl p-3.5 space-y-3">
            {mode === 'edit' && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-teal">Furniture Editor</span>
                  <span className="text-[10px] text-mute">{selectedFurniture ? `Floor ${selectedFurniture.floor + 1}` : 'Click furniture'}</span>
                </div>
                {!selectedFurniture ? <p className="text-[11px] text-mute">Select an unlocked item in the scene to move, rotate, resize, duplicate, or recolor it.</p> : <>
                  <div className="rounded-xl border border-line bg-white/5 p-2">
                    <p className="text-sm font-semibold text-foam">{selectedFurniture.name}</p>
                    <p className="text-[10px] text-mute">{selectedFurniture.dimensions.w.toFixed(2)} × {selectedFurniture.dimensions.d.toFixed(2)} × {selectedFurniture.dimensions.h.toFixed(2)} m · {formatLakhCrore(selectedFurniture.price)}</p>
                    {selectedFurniture.locked && <p className="text-[10px] text-gold">This catalog instance is locked.</p>}
                  </div>
                  {!selectedFurniture.locked && <>
                    <div className="flex gap-1">
                      {(['translate', 'rotate', 'scale'] as const).map((transform) => (
                        <Button key={transform} size="sm" className="flex-1" variant={transformMode === transform ? 'secondary' : 'glass'} onClick={() => setTransformMode(transform)} icon={transform === 'translate' ? <Move className="w-3 h-3" /> : transform === 'rotate' ? <RotateCw className="w-3 h-3" /> : <Scale className="w-3 h-3" />} title={`${transform} selected furniture`} />
                      ))}
                    </div>
                    <label className="block text-[10px] text-mute">Snap grid: {snapGrid === 0 ? 'off' : `${snapGrid.toFixed(2)} m`}
                      <input type="range" min={0} max={1} step={0.05} value={snapGrid} onChange={(e) => setSnapGrid(Number(e.target.value))} className="w-full accent-[#2EE6D6]" />
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['w', 'd', 'h'] as const).map((key) => (
                        <label key={key} className="text-[10px] text-mute">{key.toUpperCase()} m
                          <input type="number" min={key === 'h' ? 0.2 : 0.25} max={key === 'h' ? 3.2 : 4.5} step={0.05} value={selectedFurniture.dimensions[key]} onChange={(e) => resizeSelectedFurniture(key, Number(e.target.value))} className="mt-0.5 w-full rounded-lg border border-line bg-[#111827] px-1.5 py-1 text-foam" />
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      <Button size="sm" variant="glass" onClick={() => moveSelectedFurniture(-0.25, 0)} title="Move left">←</Button>
                      <Button size="sm" variant="glass" onClick={() => moveSelectedFurniture(0, -0.25)} title="Move forward">↑</Button>
                      <Button size="sm" variant="glass" onClick={() => moveSelectedFurniture(0, 0.25)} title="Move backward">↓</Button>
                      <Button size="sm" variant="glass" onClick={() => moveSelectedFurniture(0.25, 0)} title="Move right">→</Button>
                    </div>
                    <label className="block text-[10px] text-mute">Replace with catalog item
                      <select value={selectedFurniture.catalogId} onChange={(e) => replaceSelectedFurniture(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                        {CATALOG.map((item) => <option key={item.sku} value={item.sku}>{item.name}</option>)}
                      </select>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {PAINT_SWATCHES.map((swatch) => <button key={swatch.hex} type="button" aria-label={`Furniture colour ${swatch.name}`} title={swatch.name} onClick={() => updateFurniture({ color: swatch.hex })} className="h-6 w-6 rounded-full border border-white/40" style={{ background: swatch.hex }} />)}
                    </div>
                    <label className="block text-[10px] text-mute">Finish
                      <select value={selectedFurniture.material} onChange={(e) => updateFurniture({ material: e.target.value })} className="mt-1 w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                        {(CATALOG.find((item) => item.sku === selectedFurniture.catalogId)?.materials ?? ['fabric', 'wood', 'metal', 'stone']).map((material) => <option key={material} value={material}>{material}</option>)}
                      </select>
                    </label>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="glass" className="flex-1" onClick={duplicateSelectedFurniture}>Duplicate</Button>
                      <Button size="sm" variant="glass" className="flex-1" onClick={resetSelectedFurniture}>Reset item</Button>
                      <Button size="sm" variant="danger" className="flex-1" onClick={deleteSelectedFurniture} icon={<Trash2 className="w-3 h-3" />}>Delete</Button>
                    </div>
                    <p className="text-[10px] text-mute">Q/E rotate · Arrow keys move · hold Shift for 0.5m steps. Red outline indicates a placement conflict.</p>
                  </>}
                </>}
              </section>
            )}

            {mode === 'paint' && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-teal">Paint & Finish Studio</span>
                  <span className="text-[10px] text-mute">{selectedRoom?.name ?? 'Select a room'}</span>
                </div>
                <p className="text-[10px] text-mute">Click a room floor or wall. Individual wall faces share the finish of their adjacent room(s) in this plan schema.</p>
                <p className="text-[10px] text-mute">Wall paint</p>
                <div className="flex flex-wrap gap-1.5">
                  {PAINT_SWATCHES.map((swatch) => <button key={swatch.hex} type="button" aria-label={swatch.name} title={swatch.name} onClick={() => applyWallPaint(swatch.hex)} className="h-6 w-6 rounded-full border border-white/40" style={{ background: swatch.hex }} />)}
                </div>
                {selectedRoom && <>
                  <label className="block text-[10px] text-mute">Floor material
                    <select value={selectedRoom.materials.floor} onChange={(e) => updateRoomFinish({ floor: e.target.value })} className="mt-1 w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                      {FLOOR_FINISHES.map((finish) => <option key={finish.id} value={finish.id}>{finish.label}</option>)}
                    </select>
                  </label>
                  <p className="text-[10px] text-mute">Ceiling colour</p>
                  <div className="flex flex-wrap gap-1.5">
                    {PAINT_SWATCHES.slice(0, 8).map((swatch) => <button key={swatch.hex} type="button" aria-label={`Ceiling ${swatch.name}`} title={swatch.name} onClick={() => updateRoomFinish({ ceiling: swatch.hex })} className="h-6 w-6 rounded-full border border-white/40" style={{ background: swatch.hex }} />)}
                  </div>
                </>}
              </section>
            )}

            {selectedRoom && (
              <section className="space-y-2 border-t border-line pt-3">
                <span className="text-xs font-semibold text-gold">Design Assistant · Local</span>
                <p className="text-[10px] text-mute">Preview a deterministic palette using real room finishes and catalog items before applying it.</p>
                <select value={themeId} onChange={(e) => { setThemeId(e.target.value); setPreviewThemeId(null); }} className="w-full rounded-lg border border-line bg-[#111827] px-2 py-1.5 text-foam">
                  {WALKTHROUGH_THEMES.map((theme) => <option key={theme.id} value={theme.id}>{theme.label}</option>)}
                </select>
                <Button size="sm" variant="glass" className="w-full" onClick={() => setPreviewThemeId(themeId)}>Preview theme</Button>
                {previewTheme && <div className="rounded-xl border border-gold/30 bg-white/5 p-2 space-y-1.5">
                  <div className="flex gap-1.5"><span className="h-5 flex-1 rounded" style={{ background: previewTheme.wall }} /><span className="h-5 flex-1 rounded" style={{ background: previewTheme.furnitureColor }} /><span className="h-5 flex-1 rounded" style={{ background: FLOOR_FINISHES.find((item) => item.id === previewTheme.floor)?.color }} /></div>
                  <p className="text-[10px] text-foam">{previewTheme.explanation}</p>
                  <p className="text-[10px] text-mute">Floor: {FLOOR_FINISHES.find((item) => item.id === previewTheme.floor)?.label} · Lighting: {previewTheme.hour < 12 ? 'warm morning' : previewTheme.hour > 16 ? 'golden evening' : 'natural daylight'}</p>
                  <p className="text-[10px] text-mute">Catalog matches: {getThemeFurniture(previewTheme).map((item) => item.name).join(', ') || 'No style-tagged matches in the current catalog.'}</p>
                  <Button size="sm" variant="primary" className="w-full" onClick={() => applyTheme(previewTheme.id)}>Apply to {selectedRoom.name}</Button>
                </div>}
                <div className="space-y-1">
                  <p className="text-[10px] text-mute">Optional placement ideas (existing items only)</p>
                  {roomSuggestions.length ? roomSuggestions.map((suggestion) => <Button key={suggestion.id} size="sm" variant="glass" className="w-full" onClick={() => {
                    const item = plan.furniture.find((furniture) => furniture.id === suggestion.furnitureId);
                    if (item) handleFurnitureTransform(item.id, item.position, suggestion.rotation, item.scale);
                  }}>{suggestion.label}</Button>) : <p className="text-[10px] text-mute">No safe sofa/TV alignment action is available for this room’s current furniture.</p>}
                </div>
              </section>
            )}

            <div className="border-t border-line pt-2 text-[10px]">
              <p className={saveError ? 'text-[#ff8b7a]' : dirty || (!projectId && !lastSavedAt) ? 'text-gold' : 'text-teal'}>{saveError ? `Save failed: ${saveError}` : saving ? 'Saving project…' : dirty ? 'Unsaved changes · autosaving' : lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}` : guest ? 'Guest session · save to create a local project' : 'Project is up to date'}</p>
            </div>
          </aside>
        </>
      )}

      {!panelsOpen && <Button size="sm" variant="glass" className="absolute bottom-16 left-4 z-20" onClick={() => setPanelsOpen(true)}>Open panels</Button>}

      {/* Inline Co-Tour Room Join Popover */}
      {coTourPrompt && (
        <div className="absolute top-20 right-4 z-30 glass rounded-2xl p-3.5 w-64 space-y-2">
          <p className="text-xs font-semibold text-teal">Join Live Co-Tour Room</p>
          <input
            value={coTourInput}
            onChange={(e) => setCoTourInput(e.target.value)}
            className="w-full rounded-xl border border-line bg-white/5 px-2.5 py-1.5 text-xs text-foam"
            placeholder="tour-room-code"
          />
          <div className="flex gap-2">
            <Button size="sm" variant="primary" className="flex-1" onClick={() => joinCoTour(coTourInput)}>Join</Button>
            <Button size="sm" variant="glass" onClick={() => setCoTourPrompt(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Crosshair + Raycast Interaction Prompts */}
      {mode === 'walk' && !tourActive && !buildWheel && !photoMode && (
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
          <span>{mode === 'walk' ? 'Click canvas to look · WASD move · Shift sprint · E door · B quick paint · P photo' : mode === 'edit' ? 'Furniture Edit: click item · drag gizmo · Q/E rotate · arrows nudge' : 'Paint: select a room or wall, then apply finishes in the right panel'}</span>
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
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 0 && e.pointerType === 'mouse') return;
        const rect = padRef.current?.getBoundingClientRect();
        if (!rect) return;
        const dx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
        const dy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * -2));
        onChange({ x: dx, y: dy });
      }}
      onPointerUp={(e) => {
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
        onChange({ x: 0, y: 0 });
      }}
      onPointerCancel={() => onChange({ x: 0, y: 0 })}
      className={`absolute z-30 w-24 h-24 rounded-full glass border border-teal/50 flex items-center justify-center text-[10px] text-teal touch-none ${className}`}
    >
      {label}
    </div>
  );
}
