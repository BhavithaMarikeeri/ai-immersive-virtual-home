import { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { TransformControls, useGLTF } from '@react-three/drei';
import { FLOOR_FINISHES, type FurnitureInst, type PlanDocument } from '@aih/shared';
import { buildFurniture } from './furniture';
import { getFloorTexture } from './textures';

function segments(length: number, height: number, holes: { offset: number; width: number; sill: number; top: number }[]) {
  const sorted = [...holes].sort((a, b) => a.offset - b.offset);
  const parts: { x0: number; x1: number; y0: number; y1: number }[] = [];
  let cursor = 0;
  for (const hole of sorted) {
    const a = Math.max(0, Math.min(length, hole.offset));
    const b = Math.max(0, Math.min(length, hole.offset + hole.width));
    if (a > cursor + 0.02) parts.push({ x0: cursor, x1: a, y0: 0, y1: height });
    if (hole.sill > 0.02) parts.push({ x0: a, x1: b, y0: 0, y1: hole.sill });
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
  collidingIds?: Set<string>;
  openDoors?: Set<string>;
  lampsOn?: boolean;
  onSelectRoom?: (id: string) => void;
  onSelectWall?: (id: string) => void;
  onSelectFurniture?: (id: string) => void;
  onTransformFurniture?: (id: string, pos: { x: number; y: number; z: number }, rotation: number, scale: { x: number; y: number; z: number }) => void;
  onFloorClick?: (pt: THREE.Vector3) => void;
}

export function HouseView({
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

  return (
    <group>
      {/* Terrain + Plot Pad + Compound Wall + Driveway + Trees */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[plan.plot.width / 2, -0.05, plan.plot.depth / 2]}
        receiveShadow
        onClick={(e) => {
          if (!onFloorClick) return;
          e.stopPropagation();
          onFloorClick(e.point);
        }}
      >
        <circleGeometry args={[Math.max(plan.plot.width, plan.plot.depth) * 1.15, 56]} />
        <meshStandardMaterial color="#1d3b2a" roughness={0.95} />
      </mesh>

      {showExterior && (
        <group>
          {/* Plot concrete plinth */}
          <mesh position={[plan.plot.width / 2, -0.01, plan.plot.depth / 2]} receiveShadow>
            <boxGeometry args={[plan.plot.width + 0.6, 0.08, plan.plot.depth + 0.6]} />
            <meshStandardMaterial color="#3c4452" roughness={0.9} />
          </mesh>
          {/* Driveway */}
          <mesh position={[plan.plot.width * 0.25, 0.005, plan.plot.depth + 2.2]} receiveShadow>
            <boxGeometry args={[3.2, 0.03, 4.4]} />
            <meshStandardMaterial color="#555e6e" roughness={0.85} />
          </mesh>
          {/* Compound perimeter low wall */}
          <mesh position={[-1.4, 0.45, plan.plot.depth / 2]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.9, plan.plot.depth + 3.2]} />
            <meshStandardMaterial color="#8b8882" roughness={0.85} />
          </mesh>
          <mesh position={[plan.plot.width + 1.4, 0.45, plan.plot.depth / 2]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 0.9, plan.plot.depth + 3.2]} />
            <meshStandardMaterial color="#8b8882" roughness={0.85} />
          </mesh>
          <mesh position={[plan.plot.width / 2, 0.45, -1.6]} castShadow receiveShadow>
            <boxGeometry args={[plan.plot.width + 3, 0.9, 0.16]} />
            <meshStandardMaterial color="#8b8882" roughness={0.85} />
          </mesh>
          {/* Landscaping trees outside plot */}
          {[
            [-2.6, 1.5],
            [plan.plot.width + 2.6, 2.2],
            [plan.plot.width + 2.4, plan.plot.depth - 1.5],
          ].map(([tx, tz], i) => (
            <group key={i} position={[tx, 0, tz]}>
              <mesh position={[0, 0.9, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.18, 1.8, 8]} />
                <meshStandardMaterial color="#5c422c" roughness={0.9} />
              </mesh>
              <mesh position={[0, 2.2, 0]} castShadow>
                <dodecahedronGeometry args={[0.95, 1]} />
                <meshStandardMaterial color="#2a6041" roughness={0.82} />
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
                    const room = plan.rooms.find((r) => wall.roomIds.includes(r.id));
                    const isSel = wall.id === selectedWallId;
                    const color = isSel ? '#2EE6D6' : wall.kind === 'railing' ? '#d9d3c7' : room?.materials.wall ?? '#f3f0e8';
                    const wallH = Math.min(wall.height, Math.max(0.2, cut - wall.base));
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
                        {segments(length, wallH, holes).map((part, i) => (
                          <mesh key={i} position={[(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2, 0]} castShadow receiveShadow>
                            <boxGeometry args={[Math.max(0.02, part.x1 - part.x0), Math.max(0.02, part.y1 - part.y0), wall.thickness]} />
                            <meshStandardMaterial color={color} roughness={0.84} />
                          </mesh>
                        ))}
                        {/* Skirting trim along wall base */}
                        {wall.kind === 'wall' && (
                          <mesh position={[length / 2, 0.05, 0]} receiveShadow>
                            <boxGeometry args={[length, 0.09, wall.thickness + 0.02]} />
                            <meshStandardMaterial color="#d8cfc0" roughness={0.6} />
                          </mesh>
                        )}
                        {plan.openings
                          .filter((o) => o.wallId === wall.id && o.kind === 'window')
                          .map((o) => (
                            <group key={o.id} position={[o.offset + o.width / 2, o.sill + o.height / 2, 0]}>
                              <mesh>
                                <boxGeometry args={[o.width * 0.94, o.height * 0.94, 0.02]} />
                                <meshStandardMaterial
                                  color="#9fd8e8"
                                  transparent
                                  opacity={0.35}
                                  roughness={0.05}
                                  metalness={0.15}
                                  emissive="#ffbf7a"
                                  emissiveIntensity={lampsOn ? 0.35 : 0.08}
                                />
                              </mesh>
                            </group>
                          ))}
                        {plan.openings
                          .filter((o) => o.wallId === wall.id && o.kind === 'door')
                          .map((o) => {
                            const isOpen = openDoors?.has(o.id);
                            return (
                              <group key={o.id} position={[o.offset + 0.04, o.height / 2, wall.thickness / 2]} rotation={[0, isOpen ? 1.35 : 0, 0]}>
                                <mesh position={[o.width * 0.45, 0, 0]} castShadow>
                                  <boxGeometry args={[o.width * 0.9, o.height * 0.96, 0.04]} />
                                  <meshStandardMaterial color="#6b4a32" roughness={0.5} />
                                </mesh>
                              </group>
                            );
                          })}
                      </group>
                    );
                  })}

              {/* Columns */}
              {showWalls &&
                plan.columns
                  .filter((c) => c.floor === floor.level && floor.elevation < cut)
                  .map((col) => (
                    <mesh key={col.id} position={[col.x, floor.elevation + floor.height / 2, col.y]} castShadow receiveShadow>
                      <boxGeometry args={[col.size, Math.min(floor.height, Math.max(0.2, cut - floor.elevation)), col.size]} />
                      <meshStandardMaterial color="#dcd7ce" roughness={0.7} />
                    </mesh>
                  ))}

              {/* Room floor slabs + optional ceilings */}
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

              {/* Stairs */}
              {plan.stairs
                .filter((s) => s.floor === floor.level)
                .map((stair) =>
                  Array.from({ length: stair.steps }, (_, i) => (
                    <mesh
                      key={`${stair.id}-${i}`}
                      position={[
                        stair.x + stair.w / 2,
                        floor.elevation + ((i + 1) * floor.height) / stair.steps / 2,
                        stair.y + (stair.d * i) / stair.steps + stair.d / stair.steps / 2,
                      ]}
                      castShadow
                      receiveShadow
                    >
                      <boxGeometry args={[stair.w, ((i + 1) * floor.height) / stair.steps, stair.d / stair.steps]} />
                      <meshStandardMaterial color="#c4b6a4" roughness={0.65} />
                    </mesh>
                  )),
                )}

              {/* Room ceiling lamps when lampsOn */}
              {lampsOn &&
                plan.lights
                  .filter((l) => l.floor === floor.level)
                  .map((l) => (
                    <pointLight key={l.id} position={[l.position.x, l.position.y, l.position.z]} intensity={l.intensity * 1.4} distance={9} color={l.color} />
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
                      onSelect={() => onSelectFurniture?.(item.id)}
                      onTransform={(pos, rot, scale) => onTransformFurniture?.(item.id, pos, rot, scale)}
                    />
                  ))}
            </group>
          );
        })}

      {/* Roof */}
      {showRoof && cut > maxY && (
        <group position={[0, explode * (plan.floors.length - 1) * 1.4, 0]}>
          {plan.roof.type === 'flat' ? (
            <mesh position={[plan.plot.width / 2, maxY + 0.08, plan.plot.depth / 2]} receiveShadow castShadow>
              <boxGeometry args={[plan.plot.width + plan.roof.overhang * 2, 0.18, plan.plot.depth + plan.roof.overhang * 2]} />
              <meshStandardMaterial color="#d9d4cc" roughness={0.8} />
            </mesh>
          ) : (
            <mesh position={[plan.plot.width / 2, maxY + 0.85, plan.plot.depth / 2]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[Math.max(plan.plot.width, plan.plot.depth) * 0.72, 1.8, 4]} />
              <meshStandardMaterial color="#3e4654" roughness={0.75} />
            </mesh>
          )}
        </group>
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
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(roomPoly.map((p) => new THREE.Vector2(p.x, p.y)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(Math.PI / 2);
    return geo;
  }, [roomPoly]);

  const map = useMemo(() => getFloorTexture(floorId, color), [floorId, color]);

  return (
    <group>
      <mesh
        geometry={geometry}
        position={[0, elevation + 0.03, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onClick(e.point);
        }}
      >
        <meshStandardMaterial
          color={map ? '#ffffff' : color}
          map={map ?? undefined}
          roughness={floorId === 'marble' || floorId === 'vitrified' ? 0.28 : 0.62}
          metalness={0.05}
          emissive={selected ? '#2EE6D6' : '#000000'}
          emissiveIntensity={selected ? 0.14 : 0}
          side={THREE.DoubleSide}
        />
      </mesh>
      {showCeiling && (
        <mesh geometry={geometry} position={[0, elevation + height - 0.04, 0]}>
          <meshStandardMaterial color={ceilingColor} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function GlbModel({ url, fallback }: { url: string; fallback: THREE.Group }) {
  const gltf = useGLTF(url, true);
  if (!gltf?.scene) return <primitive object={fallback} />;
  return <primitive object={gltf.scene.clone()} />;
}

function FurniturePiece({
  item,
  selected,
  colliding,
  transformMode,
  onSelect,
  onTransform,
}: {
  item: FurnitureInst;
  selected: boolean;
  colliding: boolean;
  transformMode: 'translate' | 'rotate' | 'scale';
  onSelect: () => void;
  onTransform: (pos: { x: number; y: number; z: number }, rot: number, scale: { x: number; y: number; z: number }) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const object = useMemo(() => buildFurniture(item.procedural, colliding ? '#ff8b7a' : item.color, item.dimensions), [item.procedural, item.color, item.dimensions, colliding]);
  const url = `/models/${item.procedural}.glb`;
  const useExternal = Boolean(item.catalogId && false); // Optional GLB override when present via catalog glbUrl

  const node = (
    <group
      ref={groupRef}
      position={[item.position.x, item.position.y, item.position.z]}
      rotation={[0, item.rotation, 0]}
      scale={[item.scale.x, item.scale.y, item.scale.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {useExternal ? (
        <Suspense fallback={<primitive object={object} />}>
          <GlbModel url={url} fallback={object} />
        </Suspense>
      ) : (
        <primitive object={object} />
      )}
      {selected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(item.dimensions.w, item.dimensions.d) * 0.52, Math.max(item.dimensions.w, item.dimensions.d) * 0.6, 28]} />
          <meshBasicMaterial color={colliding ? '#ff8b7a' : '#2EE6D6'} />
        </mesh>
      )}
    </group>
  );

  if (selected && !item.locked) {
    return (
      <TransformControls
        mode={transformMode}
        object={groupRef.current ?? undefined}
        onMouseUp={() => {
          const g = groupRef.current;
          if (!g) return;
          onTransform(
            { x: Number(g.position.x.toFixed(2)), y: item.position.y, z: Number(g.position.z.toFixed(2)) },
            g.rotation.y,
            { x: Number(g.scale.x.toFixed(2)), y: Number(g.scale.y.toFixed(2)), z: Number(g.scale.z.toFixed(2)) },
          );
        }}
      >
        {node}
      </TransformControls>
    );
  }
  return node;
}
