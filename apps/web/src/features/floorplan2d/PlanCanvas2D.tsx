import { useEffect, useRef, useState } from 'react';
import { Arc, Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import {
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
import { LETTER_NAME, STYLE_PRESETS } from '@aih/shared';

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
}

export function PlanCanvas2D({
  plan,
  activeFloor,
  tool,
  roomType,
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
}: PlanCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [pan, setPan] = useState({ x: 48, y: 48 });
  const [drawStart, setDrawStart] = useState<Vec2 | null>(null);
  const [cursorM, setCursorM] = useState<Vec2 | null>(null);
  const [traceImg, setTraceImg] = useState<HTMLImageElement | null>(null);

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

  function toMeters(stage: Konva.Stage): Vec2 | null {
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    const raw = { x: (pos.x - pan.x) / pxPerM, y: (pos.y - pan.y) / pxPerM };
    return snapGrid ? snapPoint(raw, 0.25) : raw;
  }

  function findNearestWall(pt: Vec2): { wall: Wall; offset: number } | null {
    let best: { wall: Wall; offset: number; d: number } | null = null;
    for (const w of plan.walls.filter((wl) => wl.floor === activeFloor)) {
      const hit = closestOnSegment(pt, w.a, w.b);
      if (hit.d < 0.45 && (!best || hit.d < best.d)) {
        const len = dist(w.a, w.b);
        best = { wall: w, offset: hit.t * len, d: hit.d };
      }
    }
    return best ? { wall: best.wall, offset: best.offset } : null;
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
              normal: { x: 0, y: 1 },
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
        const manualWalls = plan.walls.filter((wl) => wl.manual);
        const synced = syncWalls({ ...plan, rooms: [...plan.rooms, newRoom] });
        onUpdatePlan({
          ...synced,
          walls: [...synced.walls, ...manualWalls],
          plot: {
            width: Math.max(plan.plot.width, x + w),
            depth: Math.max(plan.plot.depth, y + h),
          },
        });
        setDrawStart(null);
      }
      return;
    }

    if (tool === 'door' || tool === 'window') {
      const hit = findNearestWall(pt);
      if (!hit) return;
      const wLen = dist(hit.wall.a, hit.wall.b);
      const width = tool === 'door' ? Math.min(0.95, wLen * 0.6) : Math.min(1.4, wLen * 0.5);
      const offset = Math.max(0.08, Math.min(wLen - width - 0.08, hit.offset - width / 2));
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
      const text = window.prompt('Label text:', 'Note');
      if (text?.trim()) {
        onUpdatePlan({ ...plan, labels: [...plan.labels, { id: uid('lbl'), x: pt.x, y: pt.y, text: text.trim(), floor: activeFloor }] });
      }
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

  const floorRooms = plan.rooms.filter((r) => r.floor === activeFloor);
  const floorWalls = plan.walls.filter((w) => w.floor === activeFloor);
  const floorWallIds = new Set(floorWalls.map((w) => w.id));
  const floorOpenings = plan.openings.filter((o) => floorWallIds.has(o.wallId));
  const floorFurniture = plan.furniture.filter((f) => f.floor === activeFloor);
  const floorStairs = plan.stairs.filter((s) => s.floor === activeFloor);
  const floorCols = plan.columns.filter((c) => c.floor === activeFloor);
  const floorDims = plan.dimensions.filter((d) => d.floor === activeFloor);
  const floorLabels = plan.labels.filter((l) => l.floor === activeFloor);

  const gridSpanM = Math.max(24, Math.ceil(plan.plot.width + 6), Math.ceil(plan.plot.depth + 6));

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[540px] bg-[#0a101d] overflow-hidden select-none">
      {/* Live coordinate readout */}
      <div className="absolute bottom-3 left-3 z-10 glass rounded-lg px-2.5 py-1 text-[11px] font-mono text-mute">
        {cursorM ? `X: ${cursorM.x.toFixed(2)}m · Y: ${cursorM.y.toFixed(2)}m` : 'Move cursor over canvas'} · Zoom {(zoom * 100).toFixed(0)}%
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
        <Layer>
          {/* Plot boundary */}
          <Rect
            x={0}
            y={0}
            width={plan.plot.width * pxPerM}
            height={plan.plot.depth * pxPerM}
            stroke="rgba(232,184,109,0.4)"
            strokeWidth={1.5}
            dash={[6, 4]}
          />

          {/* Grid lines */}
          {Array.from({ length: gridSpanM + 1 }, (_, i) => (
            <Group key={i}>
              <Line points={[i * pxPerM, 0, i * pxPerM, gridSpanM * pxPerM]} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              <Line points={[0, i * pxPerM, gridSpanM * pxPerM, i * pxPerM]} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              {i <= Math.ceil(plan.plot.width) + 2 && (
                <Text x={i * pxPerM + 2} y={-16} text={`${i}m`} fontSize={10} fill="#93a0b8" />
              )}
              {i <= Math.ceil(plan.plot.depth) + 2 && (
                <Text x={-26} y={i * pxPerM + 2} text={`${i}m`} fontSize={10} fill="#93a0b8" />
              )}
            </Group>
          ))}

          {/* Optional Blueprint Trace Image */}
          {traceImg && traceLayer && (
            <KonvaImage
              image={traceImg}
              x={0}
              y={0}
              width={traceLayer.widthM * pxPerM}
              height={traceLayer.depthM * pxPerM}
              opacity={traceLayer.opacity}
              listening={false}
            />
          )}

          {/* Rooms */}
          {floorRooms.map((room) => {
            const pts = room.polygon.flatMap((p) => [p.x * pxPerM, p.y * pxPerM]);
            const xs = room.polygon.map((p) => p.x);
            const ys = room.polygon.map((p) => p.y);
            const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * pxPerM;
            const cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * pxPerM;
            const selected = room.id === selectedRoomId;
            return (
              <Group
                key={room.id}
                onClick={(e) => {
                  e.cancelBubble = true;
                  if (tool === 'eraser') {
                    const next = syncWalls({ ...plan, rooms: plan.rooms.filter((r) => r.id !== room.id) });
                    onUpdatePlan(next);
                  } else if (tool === 'select') {
                    onSelectRoom(room.id);
                  }
                }}
              >
                <Line
                  points={pts}
                  closed
                  fill={ROOM_FILL[room.type] ?? 'rgba(255,255,255,0.08)'}
                  stroke={selected ? '#E8B86D' : 'rgba(255,255,255,0.18)'}
                  strokeWidth={selected ? 2.5 : 1}
                />
                <Text x={cx - 42} y={cy - 12} width={84} align="center" text={room.name} fontSize={11} fontStyle="bold" fill="#e8eef9" />
                <Text x={cx - 42} y={cy + 2} width={84} align="center" text={`${polygonArea(room.polygon).toFixed(1)} m²`} fontSize={10} fill="#93a0b8" />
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
                  <Text
                    x={((w.a.x + w.b.x) / 2) * pxPerM - 16}
                    y={((w.a.y + w.b.y) / 2) * pxPerM - 12}
                    text={`${len.toFixed(1)}m`}
                    fontSize={9}
                    fill="#E8B86D"
                  />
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
                  <Arc x={sx} y={sy} innerRadius={0} outerRadius={o.width * pxPerM} angle={90} rotation={angle} stroke="rgba(232,184,109,0.55)" strokeWidth={1} dash={[3, 3]} />
                )}
              </Group>
            );
          })}

          {/* Stairs & Columns */}
          {floorStairs.map((s) => (
            <Group
              key={s.id}
              onClick={(e) => {
                e.cancelBubble = true;
                if (tool === 'eraser') onUpdatePlan({ ...plan, stairs: plan.stairs.filter((x) => x.id !== s.id) });
              }}
            >
              <Rect x={s.x * pxPerM} y={s.y * pxPerM} width={s.w * pxPerM} height={s.d * pxPerM} stroke="#E8B86D" fill="rgba(232,184,109,0.12)" strokeWidth={1.5} />
              <Text x={s.x * pxPerM + 4} y={s.y * pxPerM + 4} text="Stairs" fontSize={9} fill="#E8B86D" />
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
                <Circle radius={2.5} fill="#070B14" />
              </Group>
            );
          })}

          {/* Dimensions & Labels */}
          {floorDims.map((d) => (
            <Group key={d.id}>
              <Line points={[d.a.x * pxPerM, d.a.y * pxPerM, d.b.x * pxPerM, d.b.y * pxPerM]} stroke="#2EE6D6" strokeWidth={1.2} dash={[4, 3]} />
              <Text
                x={((d.a.x + d.b.x) / 2) * pxPerM - 16}
                y={((d.a.y + d.b.y) / 2) * pxPerM - 14}
                text={`${dist(d.a, d.b).toFixed(2)}m`}
                fontSize={10}
                fill="#2EE6D6"
              />
            </Group>
          ))}
          {floorLabels.map((l) => (
            <Text key={l.id} x={l.x * pxPerM} y={l.y * pxPerM} text={l.text} fontSize={12} fill="#e8eef9" />
          ))}

          {/* Live drawing preview */}
          {drawStart && cursorM && (tool === 'wall' || tool === 'dimension') && (
            <Line
              points={[drawStart.x * pxPerM, drawStart.y * pxPerM, cursorM.x * pxPerM, cursorM.y * pxPerM]}
              stroke="#E8B86D"
              strokeWidth={3}
              dash={[5, 4]}
            />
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
            />
          )}
        </Layer>
      </Stage>
    </div>
  );
}
