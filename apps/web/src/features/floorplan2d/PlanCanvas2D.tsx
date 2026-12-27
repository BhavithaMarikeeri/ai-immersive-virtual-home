import { useEffect, useMemo, useRef, useState } from 'react';
import { Arc, Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import { usePlanStore } from '@/store/planStore';
import {
  LETTER_NAME,
  STYLE_PRESETS,
  aabbOverlap,
  bbox,
  closestOnSegment,
  dist,
  orthogonal,
  polygonArea,
  rectPoly,
  snap,
  snapPoint,
  syncWalls,
  uid,
  type FurnitureInst,
  type Opening,
  type PlanDocument,
  type Room,
  type RoomType,
  type Vec2,
  type Wall,
} from '@aih/shared';

export type EditorTool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'stair' | 'column' | 'dimension' | 'label' | 'eraser';

const ROOM_FILL: Record<RoomType, string> = {
  living: 'rgba(232, 184, 109, 0.18)',
  bedroom: 'rgba(46, 230, 214, 0.16)',
  kitchen: 'rgba(227, 155, 122, 0.2)',
  bathroom: 'rgba(118, 178, 224, 0.22)',
  dining: 'rgba(218, 188, 126, 0.16)',
  study: 'rgba(167, 148, 232, 0.18)',
  pooja: 'rgba(255, 208, 105, 0.22)',
  balcony: 'rgba(141, 222, 182, 0.18)',
  garage: 'rgba(150, 160, 175, 0.18)',
  utility: 'rgba(160, 175, 190, 0.16)',
  corridor: 'rgba(200, 210, 225, 0.12)',
  porch: '#B8A089',
};

interface PlanCanvas2DProps {
  plan: PlanDocument;
  activeFloor: number;
  tool: EditorTool;
  roomType: RoomType;
  labelDraft?: string;
  snapGrid: boolean;
  orthoLock: boolean;
  zoom: number;
  selectedRoomId: string | null;
  selectedWallId: string | null;
  selectedFurnitureId: string | null;
  traceLayer: { url: string; widthM: number; depthM: number; opacity: number } | null;
  onSelectRoom: (id: string | null) => void;
  onSelectWall: (id: string | null) => void;
  onSelectFurniture: (id: string | null) => void;
  onUpdatePlan: (next: PlanDocument) => void;
  onZoomChange: (next: number) => void;
  onWarning?: (msg: string) => void;
}

export function PlanCanvas2D(props: PlanCanvas2DProps) {
  const previewPlan = usePlanStore((state) => state.previewPlan);
  const isPreview = previewPlan?.id === props.plan.id;
  if (!isPreview || !previewPlan) return <PlanCanvas2DScene {...props} />;
  return (
    <PlanCanvas2DScene
      {...props}
      plan={previewPlan}
      onSelectRoom={() => undefined}
      onSelectWall={() => undefined}
      onSelectFurniture={() => undefined}
      onUpdatePlan={() => undefined}
      onWarning={() => undefined}
    />
  );
}

function PlanCanvas2DScene({
  plan,
  activeFloor,
  tool,
  roomType,
  labelDraft = 'Note',
  snapGrid,
  orthoLock,
  zoom,
  selectedRoomId,
  selectedWallId,
  selectedFurnitureId,
  traceLayer,
  onSelectRoom,
  onSelectWall,
  onSelectFurniture,
  onUpdatePlan,
  onZoomChange,
  onWarning,
}: PlanCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [pan, setPan] = useState({ x: 48, y: 48 });
  const [drawStart, setDrawStart] = useState<Vec2 | null>(null);
  const [cursorM, setCursorM] = useState<Vec2 | null>(null);
  const [traceImg, setTraceImg] = useState<HTMLImageElement | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});

  const pxPerM = 44 * zoom;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!traceLayer?.url) {
      setTraceImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setTraceImg(img);
    img.src = traceLayer.url;
  }, [traceLayer?.url]);

  const floorRooms = useMemo(() => plan.rooms.filter((r) => r.floor === activeFloor), [plan.rooms, activeFloor]);
  const floorWalls = useMemo(() => plan.walls.filter((w) => w.floor === activeFloor), [plan.walls, activeFloor]);
  const floorWallIds = useMemo(() => new Set(floorWalls.map((w) => w.id)), [floorWalls]);
  const floorOpenings = useMemo(() => plan.openings.filter((o) => floorWallIds.has(o.wallId)), [plan.openings, floorWallIds]);
  const floorFurniture = useMemo(() => plan.furniture.filter((f) => f.floor === activeFloor), [plan.furniture, activeFloor]);
  const floorStairs = useMemo(() => plan.stairs.filter((s) => s.floor === activeFloor), [plan.stairs, activeFloor]);
  const floorCols = useMemo(() => plan.columns.filter((c) => c.floor === activeFloor), [plan.columns, activeFloor]);
  const floorDims = useMemo(() => plan.dimensions.filter((d) => d.floor === activeFloor), [plan.dimensions, activeFloor]);
  const floorLabels = useMemo(() => plan.labels.filter((l) => l.floor === activeFloor), [plan.labels, activeFloor]);

  // Precompute overlapping rooms on the active floor
  const overlappingIds = useMemo(() => {
    const bad = new Set<string>();
    for (let i = 0; i < floorRooms.length; i++) {
      for (let j = i + 1; j < floorRooms.length; j++) {
        if (aabbOverlap(floorRooms[i].polygon, floorRooms[j].polygon, 0.05)) {
          bad.add(floorRooms[i].id);
          bad.add(floorRooms[j].id);
        }
      }
    }
    return bad;
  }, [floorRooms]);

  function toMeters(stage: Konva.Stage): Vec2 | null {
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    const raw = { x: (pos.x - pan.x) / pxPerM, y: (pos.y - pan.y) / pxPerM };
    return snapGrid ? snapPoint(raw, 0.25) : raw;
  }

  function findNearestWall(pt: Vec2): { wall: Wall; offset: number } | null {
    let best: { wall: Wall; offset: number; d: number } | null = null;
    for (const w of floorWalls) {
      const hit = closestOnSegment(pt, w.a, w.b);
      if (hit.d < 0.45 && (!best || hit.d < best.d)) {
        const len = dist(w.a, w.b);
        best = { wall: w, offset: hit.t * len, d: hit.d };
      }
    }
    return best ? { wall: best.wall, offset: best.offset } : null;
  }

  function snapWithGuides(x: number, y: number, w: number, h: number, ignoreId: string): { x: number; y: number; gx?: number; gy?: number } {
    let sx = snapGrid ? snap(x, 0.25) : x;
    let sy = snapGrid ? snap(y, 0.25) : y;
    let gx: number | undefined;
    let gy: number | undefined;
    const tol = 0.22;
    for (const other of floorRooms) {
      if (other.id === ignoreId) continue;
      const b = bbox(other.polygon);
      if (Math.abs(sx - b.minX) < tol) { sx = b.minX; gx = b.minX; }
      else if (Math.abs(sx - b.maxX) < tol) { sx = b.maxX; gx = b.maxX; }
      else if (Math.abs(sx + w - b.minX) < tol) { sx = b.minX - w; gx = b.minX; }
      else if (Math.abs(sx + w - b.maxX) < tol) { sx = b.maxX - w; gx = b.maxX; }
      if (Math.abs(sy - b.minY) < tol) { sy = b.minY; gy = b.minY; }
      else if (Math.abs(sy - b.maxY) < tol) { sy = b.maxY; gy = b.maxY; }
      else if (Math.abs(sy + h - b.minY) < tol) { sy = b.minY - h; gy = b.minY; }
      else if (Math.abs(sy + h - b.maxY) < tol) { sy = b.maxY - h; gy = b.maxY; }
    }
    return { x: Math.max(0, sx), y: Math.max(0, sy), gx, gy };
  }

  function handleStageClick(e: Konva.KonvaEventObject<MouseEvent>) {
    const stage = e.target.getStage();
    if (!stage) return;
    const pt = toMeters(stage);
    if (!pt) return;

    if (tool === 'select') {
      if (e.target === stage) {
        onSelectRoom(null);
        onSelectWall(null);
        onSelectFurniture(null);
      }
      return;
    }

    if (tool === 'wall' || tool === 'dimension') {
      if (!drawStart) {
        setDrawStart(pt);
        setCursorM(pt);
      } else {
        const end = orthoLock ? orthogonal(drawStart, pt) : pt;
        if (dist(drawStart, end) >= 0.2) {
          if (tool === 'wall') {
            const floorSpec = plan.floors.find((f) => f.level === activeFloor);
            const dx = end.x - drawStart.x;
            const dy = end.y - drawStart.y;
            const len = Math.hypot(dx, dy) || 1;
            const wall: Wall = {
              id: uid('wall'),
              a: drawStart,
              b: end,
              thickness: 0.16,
              height: floorSpec?.height ?? 3,
              floor: activeFloor,
              base: floorSpec?.elevation ?? activeFloor * 3,
              kind: 'wall',
              manual: true,
              roomIds: [],
              normal: { x: dy / len, y: -dx / len },
            };
            onUpdatePlan({ ...plan, walls: [...plan.walls, wall] });
          } else {
            onUpdatePlan({ ...plan, dimensions: [...plan.dimensions, { id: uid('dim'), a: drawStart, b: end, floor: activeFloor }] });
          }
        }
        setDrawStart(null);
      }
      return;
    }

    if (tool === 'room') {
      if (!drawStart) {
        setDrawStart(pt);
        setCursorM(pt);
      } else {
        const x = Math.min(drawStart.x, pt.x);
        const y = Math.min(drawStart.y, pt.y);
        const w = Math.max(1.2, Math.abs(pt.x - drawStart.x));
        const h = Math.max(1.2, Math.abs(pt.y - drawStart.y));
        const meta = Object.values(LETTER_NAME).find((m) => m.type === roomType) ?? LETTER_NAME.L;
        const preset = STYLE_PRESETS[plan.style];
        const newRoom: Room = {
          id: uid('room'),
          name: meta.en,
          nameKn: meta.kn,
          type: roomType,
          polygon: rectPoly(snap(x, 0.25), snap(y, 0.25), snap(w, 0.25), snap(h, 0.25)),
          floor: activeFloor,
          materials: { wall: preset.wall, floor: preset.floor, ceiling: preset.ceiling },
        };
        const synced = syncWalls({ ...plan, rooms: [...plan.rooms, newRoom] });
        onUpdatePlan({
          ...synced,
          plot: {
            width: Math.max(plan.plot.width, x + w),
            depth: Math.max(plan.plot.depth, y + h),
          },
        });
        onSelectRoom(newRoom.id);
        setDrawStart(null);
      }
      return;
    }

    if (tool === 'door' || tool === 'window') {
      const hit = findNearestWall(pt);
      if (!hit) {
        onWarning?.('Click closer to a wall segment to place a door or window.');
        return;
      }
      const wLen = dist(hit.wall.a, hit.wall.b);
      if (wLen < 0.9) {
        onWarning?.('This wall is too short for a standard opening (min 0.9m).');
        return;
      }
      const width = tool === 'door' ? Math.min(0.95, wLen * 0.6) : Math.min(1.4, wLen * 0.5);
      const offset = Math.max(0.08, Math.min(wLen - width - 0.08, hit.offset - width / 2));
      const collides = plan.openings.some(
        (o) => o.wallId === hit.wall.id && !(offset + width <= o.offset + 0.04 || offset >= o.offset + o.width - 0.04),
      );
      if (collides) {
        onWarning?.('Another door or window already occupies this section of the wall.');
        return;
      }
      const opening: Opening = {
        id: uid(tool),
        wallId: hit.wall.id,
        kind: tool,
        offset,
        width,
        height: tool === 'door' ? 2.1 : 1.2,
        sill: tool === 'door' ? 0 : 0.9,
        swing: 'left',
      };
      onUpdatePlan({ ...plan, openings: [...plan.openings, opening] });
      return;
    }

    if (tool === 'stair') {
      onUpdatePlan({
        ...plan,
        stairs: [...plan.stairs, { id: uid('stair'), x: pt.x, y: pt.y, w: 1.0, d: 2.4, floor: activeFloor, steps: 16, direction: 'N' }],
      });
      return;
    }

    if (tool === 'column') {
      onUpdatePlan({
        ...plan,
        columns: [...plan.columns, { id: uid('col'), x: pt.x, y: pt.y, size: 0.3, floor: activeFloor }],
      });
      return;
    }

    if (tool === 'label') {
      const text = labelDraft.trim() || 'Note';
      onUpdatePlan({ ...plan, labels: [...plan.labels, { id: uid('lbl'), x: pt.x, y: pt.y, text, floor: activeFloor }] });
    }
  }

  function handleMove(e: Konva.KonvaEventObject<MouseEvent>) {
    const stage = e.target.getStage();
    if (!stage) return;
    const pt = toMeters(stage);
    if (!pt) return;
    if (drawStart && orthoLock && (tool === 'wall' || tool === 'dimension')) {
      setCursorM(orthogonal(drawStart, pt));
    } else {
      setCursorM(pt);
    }
  }

  const gridSpanM = Math.max(24, Math.ceil(plan.plot.width + 6), Math.ceil(plan.plot.depth + 6));
  const selectedRoom = floorRooms.find((r) => r.id === selectedRoomId);
  const selectedRoomBox = selectedRoom ? bbox(selectedRoom.polygon) : null;

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[540px] bg-[#0a101d] overflow-hidden select-none">
      {/* Live coordinate readout */}
      <div className="absolute bottom-3 left-3 z-10 glass rounded-lg px-2.5 py-1 text-[11px] font-mono text-mute flex items-center gap-3">
        <span>{cursorM ? `X: ${cursorM.x.toFixed(2)}m · Y: ${cursorM.y.toFixed(2)}m` : 'Move cursor over canvas'}</span>
        <span>Zoom {(zoom * 100).toFixed(0)}%</span>
        {overlappingIds.size > 0 && <span className="text-[#ff8b7a] font-sans font-semibold">{overlappingIds.size} overlapping rooms</span>}
      </div>

      <Stage
        width={size.w}
        height={size.h}
        draggable={tool === 'select'}
        x={pan.x}
        y={pan.y}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) setPan({ x: e.target.x(), y: e.target.y() });
        }}
        onWheel={(e) => {
          e.evt.preventDefault();
          const factor = e.evt.deltaY > 0 ? 0.92 : 1.08;
          onZoomChange(Math.max(0.4, Math.min(2.6, zoom * factor)));
        }}
        onClick={handleStageClick}
        onMouseMove={handleMove}
      >
        {/* Dedicated non-interactive grid & plot layer for smooth panning/zooming */}
        <Layer listening={false}>
          <Rect
            x={0}
            y={0}
            width={plan.plot.width * pxPerM}
            height={plan.plot.depth * pxPerM}
            stroke="rgba(232,184,109,0.45)"
            strokeWidth={1.5}
            dash={[6, 4]}
          />

          {Array.from({ length: gridSpanM + 1 }, (_, i) => (
            <Group key={i}>
              <Line points={[i * pxPerM, 0, i * pxPerM, gridSpanM * pxPerM]} stroke="rgba(255,255,255,0.055)" strokeWidth={1} />
              <Line points={[0, i * pxPerM, gridSpanM * pxPerM, i * pxPerM]} stroke="rgba(255,255,255,0.055)" strokeWidth={1} />
              {i <= Math.ceil(plan.plot.width) + 2 && <Text x={i * pxPerM + 2} y={-16} text={`${i}m`} fontSize={10} fill="#93a0b8" />}
              {i <= Math.ceil(plan.plot.depth) + 2 && <Text x={-26} y={i * pxPerM + 2} text={`${i}m`} fontSize={10} fill="#93a0b8" />}
            </Group>
          ))}

          {traceImg && traceLayer && (
            <KonvaImage image={traceImg} x={0} y={0} width={traceLayer.widthM * pxPerM} height={traceLayer.depthM * pxPerM} opacity={traceLayer.opacity} />
          )}

          {/* Alignment guides */}
          {guides.x !== undefined && (
            <Line points={[guides.x * pxPerM, 0, guides.x * pxPerM, gridSpanM * pxPerM]} stroke="#2EE6D6" strokeWidth={1} dash={[4, 4]} />
          )}
          {guides.y !== undefined && (
            <Line points={[0, guides.y * pxPerM, gridSpanM * pxPerM, guides.y * pxPerM]} stroke="#2EE6D6" strokeWidth={1} dash={[4, 4]} />
          )}
        </Layer>

        {/* Interactive architecture layer */}
        <Layer>
          {/* Rooms */}
          {floorRooms.map((room) => {
            const b = bbox(room.polygon);
            const selected = room.id === selectedRoomId;
            const overlaps = overlappingIds.has(room.id);
            const localPts = room.polygon.flatMap((p) => [(p.x - b.minX) * pxPerM, (p.y - b.minY) * pxPerM]);
            return (
              <Group
                key={room.id}
                x={b.minX * pxPerM}
                y={b.minY * pxPerM}
                draggable={tool === 'select' && selected}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (tool === 'eraser') {
                    onUpdatePlan(syncWalls({ ...plan, rooms: plan.rooms.filter((r) => r.id !== room.id) }));
                    if (selected) onSelectRoom(null);
                  } else if (tool === 'select') {
                    onSelectRoom(room.id);
                  }
                }}
                onDragMove={(e) => {
                  const nx = e.target.x() / pxPerM;
                  const ny = e.target.y() / pxPerM;
                  const s = snapWithGuides(nx, ny, b.w, b.h, room.id);
                  setGuides({ x: s.gx, y: s.gy });
                }}
                onDragEnd={(e) => {
                  setGuides({});
                  const nx = e.target.x() / pxPerM;
                  const ny = e.target.y() / pxPerM;
                  const s = snapWithGuides(nx, ny, b.w, b.h, room.id);
                  const dx = s.x - b.minX;
                  const dy = s.y - b.minY;
                  e.target.x(s.x * pxPerM);
                  e.target.y(s.y * pxPerM);
                  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
                  const movedRooms = plan.rooms.map((r) =>
                    r.id === room.id ? { ...r, polygon: r.polygon.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : r,
                  );
                  const movedFurniture = plan.furniture.map((f) =>
                    f.roomId === room.id ? { ...f, position: { ...f.position, x: f.position.x + dx, z: f.position.z + dy } } : f,
                  );
                  const synced = syncWalls({ ...plan, rooms: movedRooms, furniture: movedFurniture });
                  onUpdatePlan({
                    ...synced,
                    plot: {
                      width: Math.max(plan.plot.width, s.x + b.w),
                      depth: Math.max(plan.plot.depth, s.y + b.h),
                    },
                  });
                }}
              >
                <Line
                  points={localPts}
                  closed
                  fill={overlaps ? 'rgba(255,139,122,0.22)' : ROOM_FILL[room.type] ?? 'rgba(255,255,255,0.08)'}
                  stroke={overlaps ? '#ff8b7a' : selected ? '#E8B86D' : 'rgba(255,255,255,0.2)'}
                  strokeWidth={selected || overlaps ? 2.4 : 1}
                  dash={overlaps ? [6, 4] : undefined}
                />
                <Text x={0} y={(b.h * pxPerM) / 2 - 18} width={b.w * pxPerM} align="center" text={room.name} fontSize={11} fontStyle="bold" fill="#e8eef9" listening={false} />
                <Text x={0} y={(b.h * pxPerM) / 2 - 3} width={b.w * pxPerM} align="center" text={`${b.w.toFixed(1)} × ${b.h.toFixed(1)} m`} fontSize={9.5} fill="#E8B86D" listening={false} />
                <Text x={0} y={(b.h * pxPerM) / 2 + 10} width={b.w * pxPerM} align="center" text={`${polygonArea(room.polygon).toFixed(1)} m²`} fontSize={9} fill="#93a0b8" listening={false} />
              </Group>
            );
          })}

          {/* Walls */}
          {floorWalls.map((w) => {
            const selected = w.id === selectedWallId;
            const len = dist(w.a, w.b);
            return (
              <Group
                key={w.id}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (tool === 'eraser') {
                    onUpdatePlan({ ...plan, walls: plan.walls.filter((x) => x.id !== w.id), openings: plan.openings.filter((o) => o.wallId !== w.id) });
                  } else if (tool === 'select') {
                    onSelectWall(w.id);
                  }
                }}
              >
                <Line
                  points={[w.a.x * pxPerM, w.a.y * pxPerM, w.b.x * pxPerM, w.b.y * pxPerM]}
                  stroke={selected ? '#2EE6D6' : w.kind === 'railing' ? '#93a0b8' : '#e8eef9'}
                  strokeWidth={Math.max(3, w.thickness * pxPerM)}
                  lineCap="square"
                />
                {len > 1.2 && (
                  <Text x={((w.a.x + w.b.x) / 2) * pxPerM - 16} y={((w.a.y + w.b.y) / 2) * pxPerM - 12} text={`${len.toFixed(1)}m`} fontSize={9} fill="#E8B86D" listening={false} />
                )}
              </Group>
            );
          })}

          {/* Openings (Doors & Windows) */}
          {floorOpenings.map((o) => {
            const w = floorWalls.find((wl) => wl.id === o.wallId);
            if (!w) return null;
            const len = dist(w.a, w.b) || 1;
            const dx = (w.b.x - w.a.x) / len;
            const dy = (w.b.y - w.a.y) / len;
            const sx = (w.a.x + dx * o.offset) * pxPerM;
            const sy = (w.a.y + dy * o.offset) * pxPerM;
            const ex = (w.a.x + dx * (o.offset + o.width)) * pxPerM;
            const ey = (w.a.y + dy * (o.offset + o.width)) * pxPerM;
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            return (
              <Group
                key={o.id}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (tool === 'eraser') onUpdatePlan({ ...plan, openings: plan.openings.filter((x) => x.id !== o.id) });
                }}
              >
                <Line points={[sx, sy, ex, ey]} stroke={o.kind === 'door' ? '#E8B86D' : '#2EE6D6'} strokeWidth={5} />
                {o.kind === 'door' && (
                  <Arc x={sx} y={sy} innerRadius={0} outerRadius={o.width * pxPerM} angle={90} rotation={angle} stroke="rgba(232,184,109,0.55)" strokeWidth={1} dash={[3, 3]} listening={false} />
                )}
              </Group>
            );
          })}

          {/* Stairs & Columns */}
          {floorStairs.map((s) => (
            <Group
              key={s.id}
              draggable={tool === 'select'}
              onClick={(e) => {
                e.cancelBubble = true;
                if (tool === 'eraser') onUpdatePlan({ ...plan, stairs: plan.stairs.filter((x) => x.id !== s.id) });
              }}
              onDragEnd={(e) => {
                const nx = snapGrid ? snap(e.target.x() / pxPerM, 0.25) : e.target.x() / pxPerM;
                const ny = snapGrid ? snap(e.target.y() / pxPerM, 0.25) : e.target.y() / pxPerM;
                onUpdatePlan({ ...plan, stairs: plan.stairs.map((st) => (st.id === s.id ? { ...st, x: Math.max(0, nx), y: Math.max(0, ny) } : st)) });
              }}
              x={s.x * pxPerM}
              y={s.y * pxPerM}
            >
              <Rect width={s.w * pxPerM} height={s.d * pxPerM} stroke="#E8B86D" fill="rgba(232,184,109,0.14)" strokeWidth={1.5} />
              {Array.from({ length: Math.min(8, s.steps) }, (_, i) => {
                const ty = ((i + 1) / (Math.min(8, s.steps) + 1)) * s.d * pxPerM;
                return <Line key={i} points={[0, ty, s.w * pxPerM, ty]} stroke="rgba(232,184,109,0.45)" strokeWidth={1} listening={false} />;
              })}
              <Text x={4} y={4} text={`Stairs ${s.direction}`} fontSize={9} fill="#E8B86D" listening={false} />
            </Group>
          ))}
          {floorCols.map((c) => (
            <Rect
              key={c.id}
              x={(c.x - c.size / 2) * pxPerM}
              y={(c.y - c.size / 2) * pxPerM}
              width={c.size * pxPerM}
              height={c.size * pxPerM}
              fill="#e8eef9"
              onClick={(e) => {
                e.cancelBubble = true;
                if (tool === 'eraser') onUpdatePlan({ ...plan, columns: plan.columns.filter((x) => x.id !== c.id) });
              }}
            />
          ))}

          {/* Furniture */}
          {floorFurniture.map((f: FurnitureInst) => {
            const selected = f.id === selectedFurnitureId;
            return (
              <Group
                key={f.id}
                x={f.position.x * pxPerM}
                y={f.position.z * pxPerM}
                rotation={(-f.rotation * 180) / Math.PI}
                draggable={tool === 'select' && !f.locked}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (tool === 'eraser') onUpdatePlan({ ...plan, furniture: plan.furniture.filter((x) => x.id !== f.id) });
                  else onSelectFurniture(f.id);
                }}
                onDragEnd={(e) => {
                  const nx = snapGrid ? snap(e.target.x() / pxPerM, 0.1) : e.target.x() / pxPerM;
                  const nz = snapGrid ? snap(e.target.y() / pxPerM, 0.1) : e.target.y() / pxPerM;
                  onUpdatePlan({
                    ...plan,
                    furniture: plan.furniture.map((item) => (item.id === f.id ? { ...item, position: { ...item.position, x: nx, z: nz } } : item)),
                  });
                }}
              >
                <Rect
                  offsetX={(f.dimensions.w * pxPerM) / 2}
                  offsetY={(f.dimensions.d * pxPerM) / 2}
                  width={f.dimensions.w * pxPerM}
                  height={f.dimensions.d * pxPerM}
                  fill={f.color}
                  opacity={0.78}
                  stroke={selected ? '#2EE6D6' : '#070B14'}
                  strokeWidth={selected ? 2.5 : 1}
                  cornerRadius={4}
                />
                <Circle radius={2.5} fill="#070B14" listening={false} />
              </Group>
            );
          })}

          {/* Corner resize handle for selected room */}
          {tool === 'select' && selectedRoom && selectedRoomBox && (
            <Rect
              x={selectedRoomBox.maxX * pxPerM - 7}
              y={selectedRoomBox.maxY * pxPerM - 7}
              width={14}
              height={14}
              cornerRadius={3}
              fill="#2EE6D6"
              stroke="#070B14"
              strokeWidth={1.5}
              draggable
              onDragEnd={(e) => {
                e.cancelBubble = true;
                const newMaxX = e.target.x() / pxPerM + 7 / pxPerM;
                const newMaxY = e.target.y() / pxPerM + 7 / pxPerM;
                const nw = Math.max(1.2, snapGrid ? snap(newMaxX - selectedRoomBox.minX, 0.25) : newMaxX - selectedRoomBox.minX);
                const nh = Math.max(1.2, snapGrid ? snap(newMaxY - selectedRoomBox.minY, 0.25) : newMaxY - selectedRoomBox.minY);
                const nextRooms = plan.rooms.map((r) =>
                  r.id === selectedRoom.id ? { ...r, polygon: rectPoly(selectedRoomBox.minX, selectedRoomBox.minY, nw, nh) } : r,
                );
                const synced = syncWalls({ ...plan, rooms: nextRooms });
                onUpdatePlan({
                  ...synced,
                  plot: {
                    width: Math.max(plan.plot.width, selectedRoomBox.minX + nw),
                    depth: Math.max(plan.plot.depth, selectedRoomBox.minY + nh),
                  },
                });
              }}
            />
          )}

          {/* Dimensions & Labels */}
          {floorDims.map((d) => (
            <Group key={d.id}>
              <Line points={[d.a.x * pxPerM, d.a.y * pxPerM, d.b.x * pxPerM, d.b.y * pxPerM]} stroke="#2EE6D6" strokeWidth={1.2} dash={[4, 3]} />
              <Text x={((d.a.x + d.b.x) / 2) * pxPerM - 16} y={((d.a.y + d.b.y) / 2) * pxPerM - 14} text={`${dist(d.a, d.b).toFixed(2)}m`} fontSize={10} fill="#2EE6D6" listening={false} />
            </Group>
          ))}
          {floorLabels.map((l) => (
            <Text key={l.id} x={l.x * pxPerM} y={l.y * pxPerM} text={l.text} fontSize={12} fill="#e8eef9" />
          ))}

          {/* Live drawing preview */}
          {drawStart && cursorM && (tool === 'wall' || tool === 'dimension') && (
            <Line points={[drawStart.x * pxPerM, drawStart.y * pxPerM, cursorM.x * pxPerM, cursorM.y * pxPerM]} stroke="#E8B86D" strokeWidth={3} dash={[5, 4]} listening={false} />
          )}
          {drawStart && cursorM && tool === 'room' && (
            <Rect
              x={Math.min(drawStart.x, cursorM.x) * pxPerM}
              y={Math.min(drawStart.y, cursorM.y) * pxPerM}
              width={Math.abs(cursorM.x - drawStart.x) * pxPerM}
              height={Math.abs(cursorM.y - drawStart.y) * pxPerM}
              stroke="#2EE6D6"
              fill="rgba(46,230,214,0.12)"
              strokeWidth={2}
              dash={[5, 4]}
              listening={false}
            />
          )}
        </Layer>
      </Stage>
    </div>
  );
}
