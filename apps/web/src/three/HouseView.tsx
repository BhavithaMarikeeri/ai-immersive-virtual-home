import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { TransformControls } from '@react-three/drei';
import { FLOOR_FINISHES, type FloorSpec, type FurnitureInst, type PlanDocument, type Stair } from '@aih/shared';
import { buildFurniture, disposeObject3D } from './furniture';
import { getFloorPbr, getWallBumpTexture } from './textures';
import { usePlanStore } from '@/store/planStore';

function segments(length: number, height: number, holes: { offset: number; width: number; sill: number; top: number }[]) {
  const sorted = [...holes].sort((a, b) => a.offset - b.offset);
  const parts: { x0: number; x1: number; y0: number; y1: number }[] = [];
  let cursor = 0;
  for (const hole of sorted) {
    const a = Math.max(0, Math.min(length, hole.offset));
    const b = Math.max(0, Math.min(length, hole.offset + hole.width));
    if (a > cursor + 0.02) parts.push({ x0: cursor, x1: a, y0: 0, y1: height });
    if (hole.sill > 0.02) parts.push({ x0: a, x1: b, y0: 0, y1: Math.min(height, hole.sill) });
    if (height - hole.top > 0.02) parts.push({ x0: a, x1: b, y0: hole.top, y1: height });
    cursor = Math.max(cursor, b);
  }
  if (length - cursor > 0.02) parts.push({ x0: cursor, x1: length, y0: 0, y1: height });
  return parts;
}

export interface HouseViewProps {
  plan: PlanDocument;
  cut?: number;
  explode?: number;
  floorOnly?: number | null;
  showExterior?: boolean;
  showCeilings?: boolean;
  buildProgress?: number;
  selectedRoomId?: string | null;
  selectedWallId?: string | null;
  selectedFurnitureId?: string | null;
  transformMode?: 'translate' | 'rotate' | 'scale';
  transformSnap?: number;
  collidingIds?: Set<string>;
  openDoors?: Set<string>;
  lampsOn?: boolean;
  onSelectRoom?: (id: string) => void;
  onSelectWall?: (id: string) => void;
  onSelectFurniture?: (id: string) => void;
  onTransformFurniture?: (id: string, pos: { x: number; y: number; z: number }, rotation: number, scale: { x: number; y: number; z: number }) => boolean | void;
  onFloorClick?: (pt: THREE.Vector3) => void;
}

export function HouseView(props: HouseViewProps) {
  const previewPlan = usePlanStore((state) => state.previewPlan);
  const isPreview = previewPlan?.id === props.plan.id;
  return (
    <HouseViewScene
      {...props}
      plan={isPreview && previewPlan ? previewPlan : props.plan}
      {...(isPreview ? {
        onSelectRoom: undefined,
        onSelectWall: undefined,
        onSelectFurniture: undefined,
        onTransformFurniture: undefined,
        onFloorClick: undefined,
      } : {})}
    />
  );
}

function HouseViewScene({
  plan,
  cut = 99,
  explode = 0,
  floorOnly = null,
  showExterior = true,
  showCeilings = false,
  buildProgress = 1,
  selectedRoomId = null,
  selectedWallId = null,
  selectedFurnitureId = null,
  transformMode = 'translate',
  transformSnap = 0,
  collidingIds,
  openDoors,
  lampsOn = false,
  onSelectRoom,
  onSelectWall,
  onSelectFurniture,
  onTransformFurniture,
  onFloorClick,
}: HouseViewProps) {
  const floors = plan.floors.filter((f) => floorOnly === null || f.level === floorOnly);
  const showStructure = buildProgress >= 0.15;
  const showWalls = buildProgress >= 0.3;
  const showRoof = buildProgress >= 0.72;
  const showFurniture = buildProgress >= 0.85;
  const topFloor = plan.floors[plan.floors.length - 1];
  const maxY = (topFloor?.elevation ?? 0) + (topFloor?.height ?? 3);
  const wallBump = useMemo(() => getWallBumpTexture(), []);

  return (
    <group>
      {/* Terrain ground */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[plan.plot.width / 2, -0.06, plan.plot.depth / 2]}
        receiveShadow
        onClick={(e) => {
          if (!onFloorClick) return;
          e.stopPropagation();
          onFloorClick(e.point);
        }}
      >
        <circleGeometry args={[Math.max(plan.plot.width, plan.plot.depth) * 1.4, 48]} />
        <meshStandardMaterial color="#1f3f2c" roughness={0.96} />
      </mesh>

      {showExterior && (
        <group>
          {/* Elevated plinth slab */}
          <mesh position={[plan.plot.width / 2, -0.015, plan.plot.depth / 2]} receiveShadow castShadow>
            <boxGeometry args={[plan.plot.width + 0.8, 0.09, plan.plot.depth + 0.8]} />
            <meshStandardMaterial color="#484e5a" roughness={0.88} />
          </mesh>
          {/* Entrance walkway stones */}
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[plan.plot.width * 0.5, 0.008, plan.plot.depth + 0.85 + i * 0.85]} receiveShadow>
              <boxGeometry args={[1.5, 0.025, 0.62]} />
              <meshStandardMaterial color="#8f8b84" roughness={0.85} />
            </mesh>
          ))}
          {/* Driveway */}
          <mesh position={[plan.plot.width * 0.2, 0.004, plan.plot.depth + 2.2]} receiveShadow>
            <boxGeometry args={[3.1, 0.028, 4.4]} />
            <meshStandardMaterial color="#515966" roughness={0.86} />
          </mesh>
          {/* Compound wall + gate pillars */}
          <mesh position={[-1.4, 0.45, plan.plot.depth / 2]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.9, plan.plot.depth + 3.2]} />
            <meshStandardMaterial color="#8b8880" roughness={0.88} bumpMap={wallBump ?? undefined} bumpScale={0.01} />
          </mesh>
          <mesh position={[plan.plot.width + 1.4, 0.45, plan.plot.depth / 2]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.9, plan.plot.depth + 3.2]} />
            <meshStandardMaterial color="#8b8880" roughness={0.88} bumpMap={wallBump ?? undefined} bumpScale={0.01} />
          </mesh>
          <mesh position={[plan.plot.width / 2, 0.45, -1.6]} castShadow receiveShadow>
            <boxGeometry args={[plan.plot.width + 3, 0.9, 0.16]} />
            <meshStandardMaterial color="#8b8880" roughness={0.88} bumpMap={wallBump ?? undefined} bumpScale={0.01} />
          </mesh>
          {/* Gate pillars */}
          {[-0.2, 3.6].map((gx, i) => (
            <group key={i} position={[gx, 0, plan.plot.depth + 1.6]}>
              <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.42, 1.3, 0.42]} />
                <meshStandardMaterial color="#a69e90" roughness={0.82} />
              </mesh>
              <mesh position={[0, 1.34, 0]}>
                <boxGeometry args={[0.5, 0.08, 0.5]} />
                <meshStandardMaterial color="#6e6a63" roughness={0.7} />
              </mesh>
            </group>
          ))}
          {/* Landscaping trees */}
          {[
            [-2.6, 1.6],
            [plan.plot.width + 2.7, 2.2],
            [plan.plot.width + 2.5, plan.plot.depth - 1.4],
          ].map(([tx, tz], i) => (
            <group key={i} position={[tx, 0, tz]}>
              <mesh position={[0, 0.9, 0]} castShadow>
                <cylinderGeometry args={[0.1, 0.16, 1.8, 8]} />
                <meshStandardMaterial color="#593f28" roughness={0.92} />
              </mesh>
              <mesh position={[0, 2.05, 0]} castShadow>
                <dodecahedronGeometry args={[0.88, 1]} />
                <meshStandardMaterial color="#275c3d" roughness={0.84} />
              </mesh>
              <mesh position={[0.35, 2.55, 0.2]} castShadow>
                <dodecahedronGeometry args={[0.55, 1]} />
                <meshStandardMaterial color="#34754d" roughness={0.82} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {showStructure &&
        floors.map((floor) => {
          const yExplode = explode * floor.level * 1.4;
          return (
            <group key={floor.level} position={[0, yExplode, 0]}>
              {showWalls &&
                plan.walls
                  .filter((w) => w.floor === floor.level && w.base < cut)
                  .map((wall) => {
                    const dx = wall.b.x - wall.a.x;
                    const dz = wall.b.y - wall.a.y;
                    const length = Math.hypot(dx, dz) || 0.01;
                    const yaw = Math.atan2(-dz, dx);
                    const holes = plan.openings
                      .filter((o) => o.wallId === wall.id)
                      .map((o) => ({
                        offset: o.offset,
                        width: o.width,
                        sill: o.kind === 'door' ? 0 : o.sill,
                        top: o.kind === 'door' ? o.height : o.sill + o.height,
                      }));
                    const roomA = plan.rooms.find((r) => r.id === wall.roomIds[0]);
                    const roomB = wall.roomIds.length > 1 ? plan.rooms.find((r) => r.id === wall.roomIds[1]) : undefined;
                    const isExterior = wall.roomIds.length < 2;
                    const isSel = wall.id === selectedWallId;
                    const baseColor = isSel ? '#2EE6D6' : roomA?.materials.wall ?? '#f3f0e8';
                    const extColor = isSel ? '#2EE6D6' : '#e4ded2';
                    const wallH = Math.min(wall.height, Math.max(0.2, cut - wall.base));
                    const parts = segments(length, wallH, holes);

                    if (wall.kind === 'railing') {
                      const railPosts = Math.max(2, Math.ceil(length / 1.1));
                      return (
                        <group key={wall.id} position={[wall.a.x, wall.base, wall.a.y]} rotation={[0, yaw, 0]}>
                          {/* Top handrail */}
                          <mesh position={[length / 2, Math.min(1.02, wallH), 0]} castShadow>
                            <boxGeometry args={[length, 0.05, 0.07]} />
                            <meshStandardMaterial color="#3c434d" roughness={0.35} metalness={0.65} />
                          </mesh>
                          {/* Glass balustrade panel */}
                          <mesh position={[length / 2, Math.min(0.52, wallH / 2), 0]}>
                            <boxGeometry args={[Math.max(0.05, length - 0.08), Math.max(0.2, Math.min(0.88, wallH - 0.14)), 0.02]} />
                            <meshStandardMaterial color="#9fd8e8" transparent opacity={0.28} roughness={0.08} metalness={0.18} />
                          </mesh>
                          {/* Vertical posts */}
                          {Array.from({ length: railPosts + 1 }, (_, i) => (
                            <mesh key={i} position={[(length * i) / railPosts, Math.min(0.5, wallH / 2), 0]} castShadow>
                              <boxGeometry args={[0.045, Math.min(1.0, wallH), 0.045]} />
                              <meshStandardMaterial color="#3c434d" roughness={0.35} metalness={0.65} />
                            </mesh>
                          ))}
                        </group>
                      );
                    }

                    return (
                      <group
                        key={wall.id}
                        position={[wall.a.x, wall.base, wall.a.y]}
                        rotation={[0, yaw, 0]}
                        onClick={(e) => {
                          if (!onSelectWall) return;
                          e.stopPropagation();
                          onSelectWall(wall.id);
                        }}
                      >
                        {parts.map((part, i) => {
                          const pw = Math.max(0.02, part.x1 - part.x0);
                          const ph = Math.max(0.02, part.y1 - part.y0);
                          const px = (part.x0 + part.x1) / 2;
                          const py = (part.y0 + part.y1) / 2;
                          // Subtle exterior/interior face tinting when split wall has roomB or exterior
                          if (isExterior || (roomB && roomB.materials.wall !== baseColor)) {
                            const halfT = wall.thickness / 2;
                            return (
                              <group key={i}>
                                <mesh position={[px, py, -halfT / 2]} castShadow receiveShadow>
                                  <boxGeometry args={[pw, ph, halfT]} />
                                  <meshStandardMaterial color={baseColor} roughness={0.84} bumpMap={wallBump ?? undefined} bumpScale={0.008} />
                                </mesh>
                                <mesh position={[px, py, halfT / 2]} castShadow receiveShadow>
                                  <boxGeometry args={[pw, ph, halfT]} />
                                  <meshStandardMaterial
                                    color={isExterior ? extColor : roomB?.materials.wall ?? baseColor}
                                    roughness={isExterior ? 0.88 : 0.84}
                                    bumpMap={wallBump ?? undefined}
                                    bumpScale={isExterior ? 0.014 : 0.008}
                                  />
                                </mesh>
                              </group>
                            );
                          }
                          return (
                            <mesh key={i} position={[px, py, 0]} castShadow receiveShadow>
                              <boxGeometry args={[pw, ph, wall.thickness]} />
                              <meshStandardMaterial color={baseColor} roughness={0.84} bumpMap={wallBump ?? undefined} bumpScale={0.008} />
                            </mesh>
                          );
                        })}

                        {/* Skirting trim along wall base */}
                        <mesh position={[length / 2, 0.055, 0]} receiveShadow>
                          <boxGeometry args={[length, 0.1, wall.thickness + 0.024]} />
                          <meshStandardMaterial color="#d4cab8" roughness={0.55} />
                        </mesh>

                        {/* Realistic Window assemblies: frame + sill + mullion + reflective glass */}
                        {plan.openings
                          .filter((o) => o.wallId === wall.id && o.kind === 'window' && o.sill < wallH)
                          .map((o) => {
                            const frameD = wall.thickness + 0.04;
                            const bar = 0.055;
                            return (
                              <group key={o.id} position={[o.offset + o.width / 2, o.sill + o.height / 2, 0]}>
                                {/* Outer frame */}
                                <mesh position={[0, o.height / 2 - bar / 2, 0]}>
                                  <boxGeometry args={[o.width, bar, frameD]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                <mesh position={[0, -o.height / 2 + bar / 2, 0]}>
                                  <boxGeometry args={[o.width, bar, frameD]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                <mesh position={[-o.width / 2 + bar / 2, 0, 0]}>
                                  <boxGeometry args={[bar, o.height, frameD]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                <mesh position={[o.width / 2 - bar / 2, 0, 0]}>
                                  <boxGeometry args={[bar, o.height, frameD]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                {/* Center mullion & horizontal transom */}
                                <mesh>
                                  <boxGeometry args={[0.03, o.height - bar * 2, 0.045]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                <mesh position={[0, 0.08, 0]}>
                                  <boxGeometry args={[o.width - bar * 2, 0.025, 0.04]} />
                                  <meshStandardMaterial color="#2f353d" roughness={0.35} metalness={0.5} />
                                </mesh>
                                {/* Projecting sill ledge */}
                                <mesh position={[0, -o.height / 2 - 0.015, 0]} castShadow receiveShadow>
                                  <boxGeometry args={[o.width + 0.14, 0.04, wall.thickness + 0.12]} />
                                  <meshStandardMaterial color="#d8d2c7" roughness={0.62} />
                                </mesh>
                                {/* Glass pane */}
                                <mesh>
                                  <boxGeometry args={[o.width - bar * 2, o.height - bar * 2, 0.02]} />
                                  <meshStandardMaterial
                                    color="#a7dcee"
                                    transparent
                                    opacity={0.32}
                                    roughness={0.05}
                                    metalness={0.22}
                                    emissive="#ffbe70"
                                    emissiveIntensity={lampsOn ? 0.42 : 0.06}
                                  />
                                </mesh>
                              </group>
                            );
                          })}

                        {/* Realistic Door assemblies: frame + paneled leaf + brass handles */}
                        {plan.openings
                          .filter((o) => o.wallId === wall.id && o.kind === 'door')
                          .map((o) => {
                            const isOpen = openDoors?.has(o.id);
                            const frameD = wall.thickness + 0.035;
                            const jamb = 0.055;
                            const leafW = Math.max(0.4, o.width - jamb * 2);
                            const leafH = Math.max(1.5, o.height - jamb);
                            return (
                              <group key={o.id} position={[o.offset, 0, 0]}>
                                {/* Jambs & header lintel */}
                                <mesh position={[jamb / 2, o.height / 2, 0]} castShadow>
                                  <boxGeometry args={[jamb, o.height, frameD]} />
                                  <meshStandardMaterial color="#4a3322" roughness={0.48} />
                                </mesh>
                                <mesh position={[o.width - jamb / 2, o.height / 2, 0]} castShadow>
                                  <boxGeometry args={[jamb, o.height, frameD]} />
                                  <meshStandardMaterial color="#4a3322" roughness={0.48} />
                                </mesh>
                                <mesh position={[o.width / 2, o.height - jamb / 2, 0]} castShadow>
                                  <boxGeometry args={[o.width, jamb, frameD]} />
                                  <meshStandardMaterial color="#4a3322" roughness={0.48} />
                                </mesh>
                                {/* Swinging door leaf */}
                                <group position={[jamb, leafH / 2, wall.thickness / 2 - 0.02]} rotation={[0, isOpen ? 1.38 : 0, 0]}>
                                  <mesh position={[leafW / 2, 0, 0]} castShadow receiveShadow>
                                    <boxGeometry args={[leafW, leafH, 0.045]} />
                                    <meshStandardMaterial color={o.entrance ? '#563621' : '#735035'} roughness={0.46} />
                                  </mesh>
                                  {/* Inset decorative panels */}
                                  <mesh position={[leafW / 2, leafH * 0.22, 0]}>
                                    <boxGeometry args={[leafW * 0.68, leafH * 0.28, 0.055]} />
                                    <meshStandardMaterial color="#4a3220" roughness={0.5} />
                                  </mesh>
                                  <mesh position={[leafW / 2, -leafH * 0.2, 0]}>
                                    <boxGeometry args={[leafW * 0.68, leafH * 0.28, 0.055]} />
                                    <meshStandardMaterial color="#4a3220" roughness={0.5} />
                                  </mesh>
                                  {/* Brass lever handles on both sides */}
                                  <mesh position={[leafW - 0.09, -0.04, 0.04]}>
                                    <boxGeometry args={[0.1, 0.025, 0.03]} />
                                    <meshStandardMaterial color="#d4af65" roughness={0.25} metalness={0.85} />
                                  </mesh>
                                  <mesh position={[leafW - 0.09, -0.04, -0.04]}>
                                    <boxGeometry args={[0.1, 0.025, 0.03]} />
                                    <meshStandardMaterial color="#d4af65" roughness={0.25} metalness={0.85} />
                                  </mesh>
                                </group>
                              </group>
                            );
                          })}
                      </group>
                    );
                  })}

              {/* Structural Columns */}
              {showWalls &&
                plan.columns
                  .filter((c) => c.floor === floor.level && floor.elevation < cut)
                  .map((col) => (
                    <mesh key={col.id} position={[col.x, floor.elevation + floor.height / 2, col.y]} castShadow receiveShadow>
                      <boxGeometry args={[col.size, Math.min(floor.height, Math.max(0.2, cut - floor.elevation)), col.size]} />
                      <meshStandardMaterial color="#dcd7ce" roughness={0.7} bumpMap={wallBump ?? undefined} bumpScale={0.008} />
                    </mesh>
                  ))}

              {/* Room floor slabs (extruded thickness) + optional ceilings */}
              {plan.rooms
                .filter((r) => r.floor === floor.level)
                .map((room) => (
                  <RoomSlab
                    key={room.id}
                    roomPoly={room.polygon}
                    floorId={room.materials.floor}
                    color={FLOOR_FINISHES.find((f) => f.id === room.materials.floor)?.color ?? '#c4a574'}
                    ceilingColor={room.materials.ceiling}
                    elevation={floor.elevation}
                    height={floor.height}
                    selected={room.id === selectedRoomId}
                    showCeiling={showCeilings && cut > floor.elevation + floor.height}
                    onClick={(pt) => {
                      onSelectRoom?.(room.id);
                      onFloorClick?.(pt);
                    }}
                  />
                ))}

              {/* Realistic Staircases with treads, stringers, and handrails respecting direction */}
              {plan.stairs
                .filter((s) => s.floor === floor.level)
                .map((stair) => (
                  <StairAssembly key={stair.id} stair={stair} floor={floor} />
                ))}

              {/* Room ceiling lamps */}
              {lampsOn &&
                plan.lights
                  .filter((l) => l.floor === floor.level)
                  .map((l) => (
                    <group key={l.id}>
                      <pointLight position={[l.position.x, l.position.y - 0.1, l.position.z]} intensity={l.intensity * 1.4} distance={9.5} decay={2} color={l.color} />
                      <mesh position={[l.position.x, l.position.y, l.position.z]}>
                        <cylinderGeometry args={[0.14, 0.14, 0.04, 12]} />
                        <meshStandardMaterial color="#fff3d6" emissive="#ffd89c" emissiveIntensity={1.6} />
                      </mesh>
                    </group>
                  ))}

              {/* Furniture */}
              {showFurniture &&
                plan.furniture
                  .filter((f) => f.floor === floor.level)
                  .map((item) => (
                    <FurniturePiece
                      key={item.id}
                      item={item}
                      selected={item.id === selectedFurnitureId}
                      colliding={collidingIds?.has(item.id) ?? false}
                      transformMode={transformMode}
                      transformSnap={transformSnap}
                      onSelect={() => onSelectFurniture?.(item.id)}
                      onTransform={(pos, rot, scale) => onTransformFurniture?.(item.id, pos, rot, scale)}
                    />
                  ))}
            </group>
          );
        })}

      {/* Proper Architectural Roofs */}
      {showRoof && cut > maxY && (
        <RoofAssembly plan={plan} maxY={maxY} explodeY={explode * (plan.floors.length - 1) * 1.4} />
      )}
    </group>
  );
}

function StairAssembly({ stair, floor }: { stair: Stair; floor: FloorSpec }) {
  const isEW = stair.direction === 'E' || stair.direction === 'W';
  const span = isEW ? stair.w : stair.d;
  const breadth = isEW ? stair.d : stair.w;
  const stepRun = span / stair.steps;
  const stepRise = floor.height / stair.steps;

  const angleY =
    stair.direction === 'N' ? Math.PI : stair.direction === 'E' ? Math.PI / 2 : stair.direction === 'W' ? -Math.PI / 2 : 0;

  return (
    <group position={[stair.x + stair.w / 2, floor.elevation, stair.y + stair.d / 2]} rotation={[0, angleY, 0]}>
      {Array.from({ length: stair.steps }, (_, i) => {
        const y = (i + 1) * stepRise;
        const z = -span / 2 + (i + 0.5) * stepRun;
        return (
          <group key={i}>
            {/* Riser support */}
            <mesh position={[0, y - stepRise / 2, z]} castShadow receiveShadow>
              <boxGeometry args={[breadth, stepRise, stepRun * 0.96]} />
              <meshStandardMaterial color="#e6dfd3" roughness={0.78} />
            </mesh>
            {/* Wood tread cap */}
            <mesh position={[0, y, z + 0.015]} castShadow receiveShadow>
              <boxGeometry args={[breadth + 0.02, 0.04, stepRun + 0.03]} />
              <meshStandardMaterial color="#8d6241" roughness={0.5} />
            </mesh>
          </group>
        );
      })}
      {/* Side handrails */}
      {[-breadth / 2 + 0.03, breadth / 2 - 0.03].map((rx, idx) => {
        const diagLen = Math.hypot(span, floor.height);
        const slope = -Math.atan2(floor.height, span);
        return (
          <group key={idx}>
            <mesh position={[rx, floor.height / 2 + 0.85, 0]} rotation={[slope, 0, 0]} castShadow>
              <boxGeometry args={[0.045, 0.055, diagLen]} />
              <meshStandardMaterial color="#3c434d" roughness={0.32} metalness={0.7} />
            </mesh>
            {[0, 0.5, 1].map((t) => (
              <mesh key={t} position={[rx, floor.height * t + 0.42, -span / 2 + span * t]}>
                <boxGeometry args={[0.035, 0.88, 0.035]} />
                <meshStandardMaterial color="#3c434d" roughness={0.32} metalness={0.7} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

function RoofAssembly({ plan, maxY, explodeY }: { plan: PlanDocument; maxY: number; explodeY: number }) {
  const w = plan.plot.width;
  const d = plan.plot.depth;
  const oh = plan.roof.overhang;
  const rw = w + oh * 2;
  const rd = d + oh * 2;

  const hipGeo = useMemo(() => {
    if (plan.roof.type !== 'hip') return null;
    const h = 1.9;
    const hw = rw / 2;
    const hd = rd / 2;
    const ridgeHalf = Math.max(0.2, (Math.max(rw, rd) - Math.min(rw, rd)) / 2);
    const alongX = rw >= rd;
    const r0 = alongX ? [-ridgeHalf, h, 0] : [0, h, -ridgeHalf];
    const r1 = alongX ? [ridgeHalf, h, 0] : [0, h, ridgeHalf];
    const c0 = [-hw, 0, -hd];
    const c1 = [hw, 0, -hd];
    const c2 = [hw, 0, hd];
    const c3 = [-hw, 0, hd];
    const verts = alongX
      ? [
          ...c0, ...c1, ...r1, ...c0, ...r1, ...r0,
          ...c2, ...c3, ...r0, ...c2, ...r0, ...r1,
          ...c1, ...c2, ...r1,
          ...c3, ...c0, ...r0,
        ]
      : [
          ...c3, ...c0, ...r0, ...c3, ...r0, ...r1,
          ...c1, ...c2, ...r1, ...c1, ...r1, ...r0,
          ...c0, ...c1, ...r0,
          ...c2, ...c3, ...r1,
        ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  }, [plan.roof.type, rw, rd]);

  useEffect(() => {
    return () => {
      hipGeo?.dispose();
    };
  }, [hipGeo]);

  if (plan.roof.type === 'flat') {
    return (
      <group position={[w / 2, maxY + explodeY, d / 2]}>
        {/* Main slab */}
        <mesh position={[0, 0.08, 0]} receiveShadow castShadow>
          <boxGeometry args={[rw, 0.16, rd]} />
          <meshStandardMaterial color="#d9d4cb" roughness={0.82} />
        </mesh>
        {/* Parapet perimeter walls */}
        <mesh position={[0, 0.56, -rd / 2 + 0.08]} castShadow receiveShadow>
          <boxGeometry args={[rw, 0.82, 0.16]} />
          <meshStandardMaterial color="#e6e1d7" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.56, rd / 2 - 0.08]} castShadow receiveShadow>
          <boxGeometry args={[rw, 0.82, 0.16]} />
          <meshStandardMaterial color="#e6e1d7" roughness={0.85} />
        </mesh>
        <mesh position={[-rw / 2 + 0.08, 0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.82, rd]} />
          <meshStandardMaterial color="#e6e1d7" roughness={0.85} />
        </mesh>
        <mesh position={[rw / 2 - 0.08, 0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.82, rd]} />
          <meshStandardMaterial color="#e6e1d7" roughness={0.85} />
        </mesh>
      </group>
    );
  }

  if (plan.roof.type === 'gable') {
    const pitchH = 1.9;
    const slopeLen = Math.hypot(rd / 2, pitchH);
    const angle = Math.atan2(pitchH, rd / 2);
    return (
      <group position={[w / 2, maxY + explodeY, d / 2]}>
        {/* Front & back roof planes */}
        <mesh position={[0, pitchH / 2, -rd / 4]} rotation={[angle, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[rw, 0.12, slopeLen + 0.1]} />
          <meshStandardMaterial color="#424a58" roughness={0.7} />
        </mesh>
        <mesh position={[0, pitchH / 2, rd / 4]} rotation={[-angle, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[rw, 0.12, slopeLen + 0.1]} />
          <meshStandardMaterial color="#424a58" roughness={0.7} />
        </mesh>
        {/* Ridge cap */}
        <mesh position={[0, pitchH + 0.04, 0]} castShadow>
          <boxGeometry args={[rw + 0.08, 0.1, 0.18]} />
          <meshStandardMaterial color="#2f3640" roughness={0.55} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={[w / 2, maxY + explodeY, d / 2]}>
      {hipGeo && (
        <mesh geometry={hipGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#3c4452" roughness={0.68} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function RoomSlab({
  roomPoly,
  floorId,
  color,
  ceilingColor,
  elevation,
  height,
  selected,
  showCeiling,
  onClick,
}: {
  roomPoly: { x: number; y: number }[];
  floorId: string;
  color: string;
  ceilingColor: string;
  elevation: number;
  height: number;
  selected: boolean;
  showCeiling: boolean;
  onClick: (pt: THREE.Vector3) => void;
}) {
  const { slabGeo, ceilingGeo } = useMemo(() => {
    const shape = new THREE.Shape(roomPoly.map((p) => new THREE.Vector2(p.x, p.y)));
    const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
    slab.rotateX(Math.PI / 2);
    const ceil = new THREE.ShapeGeometry(shape);
    ceil.rotateX(Math.PI / 2);
    return { slabGeo: slab, ceilingGeo: ceil };
  }, [roomPoly]);

  useEffect(() => {
    return () => {
      slabGeo.dispose();
      ceilingGeo.dispose();
    };
  }, [slabGeo, ceilingGeo]);

  const pbr = useMemo(() => getFloorPbr(floorId, color), [floorId, color]);

  return (
    <group>
      <mesh
        geometry={slabGeo}
        position={[0, elevation + 0.06, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onClick(e.point);
        }}
      >
        <meshStandardMaterial
          color={pbr ? '#ffffff' : color}
          map={pbr?.map}
          roughnessMap={pbr?.roughnessMap}
          bumpMap={pbr?.bumpMap}
          bumpScale={0.012}
          roughness={pbr?.baseRoughness ?? 0.6}
          metalness={pbr?.metalness ?? 0.05}
          emissive={selected ? '#2EE6D6' : '#000000'}
          emissiveIntensity={selected ? 0.14 : 0}
        />
      </mesh>
      {showCeiling && (
        <mesh geometry={ceilingGeo} position={[0, elevation + height - 0.04, 0]}>
          <meshStandardMaterial color={ceilingColor} roughness={0.92} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function FurniturePiece({
  item,
  selected,
  colliding,
  transformMode,
  transformSnap,
  onSelect,
  onTransform,
}: {
  item: FurnitureInst;
  selected: boolean;
  colliding: boolean;
  transformMode: 'translate' | 'rotate' | 'scale';
  transformSnap: number;
  onSelect: () => void;
  onTransform: (pos: { x: number; y: number; z: number }, rot: number, scale: { x: number; y: number; z: number }) => boolean | void;
}) {
  const [groupObj, setGroupObj] = useState<THREE.Group | null>(null);
  const object = useMemo(
    () => buildFurniture(item.procedural, colliding ? '#ff8b7a' : item.color, item.dimensions, item.material),
    [item.procedural, item.color, item.dimensions, item.material, colliding],
  );

  // Properly dispose procedural geometries and materials when replaced or unmounted
  useEffect(() => {
    return () => {
      disposeObject3D(object);
    };
  }, [object]);

  const node = (
    <group
      ref={setGroupObj}
      position={[item.position.x, item.position.y, item.position.z]}
      rotation={[0, item.rotation, 0]}
      scale={[item.scale.x, item.scale.y, item.scale.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <primitive object={object} />
      {selected && (
        <>
          <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[Math.max(item.dimensions.w, item.dimensions.d) * 0.52, Math.max(item.dimensions.w, item.dimensions.d) * 0.6, 28]} />
            <meshBasicMaterial color={colliding ? '#ff8b7a' : '#2EE6D6'} />
          </mesh>
          <mesh position={[0, item.dimensions.h / 2, 0]}>
            <boxGeometry args={[item.dimensions.w + 0.06, item.dimensions.h + 0.06, item.dimensions.d + 0.06]} />
            <meshBasicMaterial color={colliding ? '#ff8b7a' : '#2EE6D6'} wireframe transparent opacity={0.75} depthTest={false} />
          </mesh>
        </>
      )}
    </group>
  );

  if (selected && !item.locked && groupObj) {
    return (
      <>
        {node}
        <TransformControls
          mode={transformMode}
          object={groupObj}
          translationSnap={transformSnap > 0 ? transformSnap : null}
          rotationSnap={transformSnap > 0 ? Math.PI / 36 : null}
          scaleSnap={transformSnap > 0 ? 0.05 : null}
          onMouseUp={() => {
            const accepted = onTransform(
              { x: Number(groupObj.position.x.toFixed(2)), y: Number(groupObj.position.y.toFixed(2)), z: Number(groupObj.position.z.toFixed(2)) },
              groupObj.rotation.y,
              { x: Number(groupObj.scale.x.toFixed(2)), y: Number(groupObj.scale.y.toFixed(2)), z: Number(groupObj.scale.z.toFixed(2)) },
            );
            if (accepted === false) {
              groupObj.position.set(item.position.x, item.position.y, item.position.z);
              groupObj.rotation.y = item.rotation;
              groupObj.scale.set(item.scale.x, item.scale.y, item.scale.z);
            }
          }}
        />
      </>
    );
  }
  return node;
}
