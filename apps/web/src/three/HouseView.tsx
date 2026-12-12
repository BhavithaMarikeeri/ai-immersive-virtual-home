import { useMemo } from 'react';
import * as THREE from 'three';
import { FLOOR_FINISHES, type PlanDocument } from '@aih/shared';
import { buildFurniture } from './furniture';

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

export function HouseView({ plan, cut = 99, explode = 0, floorOnly = null }: { plan: PlanDocument; cut?: number; explode?: number; floorOnly?: number | null }) {
  const floors = plan.floors.filter((f) => floorOnly === null || f.level === floorOnly);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[plan.plot.width / 2, -0.04, plan.plot.depth / 2]} receiveShadow>
        <circleGeometry args={[Math.max(plan.plot.width, plan.plot.depth) * 0.85, 48]} />
        <meshStandardMaterial color="#1d3b2a" roughness={1} />
      </mesh>
      {floors.map((floor) => (
        <group key={floor.level} position={[0, explode * floor.level * 1.4, 0]}>
          {plan.walls.filter((w) => w.floor === floor.level && w.base < cut).map((wall) => {
            const dx = wall.b.x - wall.a.x;
            const dz = wall.b.y - wall.a.y;
            const length = Math.hypot(dx, dz) || 0.01;
            const yaw = Math.atan2(-dz, dx);
            const holes = plan.openings
              .filter((o) => o.wallId === wall.id)
              .map((o) => ({ offset: o.offset, width: o.width, sill: o.kind === 'door' ? 0 : o.sill, top: o.kind === 'door' ? o.height : o.sill + o.height }));
            const room = plan.rooms.find((r) => wall.roomIds.includes(r.id));
            const color = wall.kind === 'railing' ? '#d9d3c7' : room?.materials.wall ?? '#f3f0e8';
            return (
              <group key={wall.id} position={[wall.a.x, wall.base, wall.a.y]} rotation={[0, yaw, 0]}>
                {segments(length, Math.min(wall.height, Math.max(0.2, cut - wall.base)), holes).map((part, i) => (
                  <mesh key={i} position={[(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[Math.max(0.02, part.x1 - part.x0), Math.max(0.02, part.y1 - part.y0), wall.thickness]} />
                    <meshStandardMaterial color={color} roughness={0.86} />
                  </mesh>
                ))}
                {plan.openings.filter((o) => o.wallId === wall.id && o.kind === 'window').map((o) => (
                  <mesh key={o.id} position={[o.offset + o.width / 2, o.sill + o.height / 2, 0]}>
                    <boxGeometry args={[o.width * 0.92, o.height * 0.92, 0.02]} />
                    <meshStandardMaterial color="#9fd8e8" transparent opacity={0.35} roughness={0.05} metalness={0.1} emissive="#ffbf7a" emissiveIntensity={0.08} />
                  </mesh>
                ))}
                {plan.openings.filter((o) => o.wallId === wall.id && o.kind === 'door').map((o) => (
                  <mesh key={o.id} position={[o.offset + 0.04, o.height / 2, wall.thickness / 2]} >
                    <boxGeometry args={[o.width * 0.9, o.height * 0.96, 0.04]} />
                    <meshStandardMaterial color="#6b4a32" roughness={0.55} />
                  </mesh>
                ))}
              </group>
            );
          })}
          {plan.rooms.filter((r) => r.floor === floor.level).map((room) => (
            <RoomFloor key={room.id} roomPoly={room.polygon} color={FLOOR_FINISHES.find((f) => f.id === room.materials.floor)?.color ?? '#c4a574'} elevation={floor.elevation} />
          ))}
          {plan.stairs.filter((s) => s.floor === floor.level).map((stair) =>
            Array.from({ length: stair.steps }, (_, i) => (
              <mesh key={`${stair.id}-${i}`} position={[stair.x + stair.w / 2, floor.elevation + ((i + 1) * 3) / stair.steps / 2, stair.y + (stair.d * i) / stair.steps + stair.d / stair.steps / 2]} castShadow receiveShadow>
                <boxGeometry args={[stair.w, ((i + 1) * 3) / stair.steps, stair.d / stair.steps]} />
                <meshStandardMaterial color="#c4b6a4" />
              </mesh>
            )),
          )}
          {plan.furniture.filter((f) => f.floor === floor.level).map((item) => (
            <FurniturePiece key={item.id} kind={item.procedural} color={item.color} dims={item.dimensions} position={[item.position.x, item.position.y + explode * item.floor * 1.4, item.position.z]} rotation={item.rotation} />
          ))}
        </group>
      ))}
      {plan.roof.type !== 'flat' ? (
        <mesh position={[plan.plot.width / 2, plan.floors[plan.floors.length - 1].elevation + 3.4, plan.plot.depth / 2]} castShadow>
          <coneGeometry args={[Math.max(plan.plot.width, plan.plot.depth) * 0.55, 1.6, 4]} />
          <meshStandardMaterial color="#3e4654" />
        </mesh>
      ) : (
        <mesh position={[plan.plot.width / 2, (plan.floors[plan.floors.length - 1]?.elevation ?? 0) + 3.05, plan.plot.depth / 2]} receiveShadow>
          <boxGeometry args={[plan.plot.width + 0.8, 0.18, plan.plot.depth + 0.8]} />
          <meshStandardMaterial color="#d9d4cc" />
        </mesh>
      )}
    </group>
  );
}

function RoomFloor({ roomPoly, color, elevation }: { roomPoly: { x: number; y: number }[]; color: string; elevation: number }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(roomPoly.map((p) => new THREE.Vector2(p.x, p.y)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(Math.PI / 2);
    return geo;
  }, [roomPoly]);
  return (
    <mesh geometry={geometry} position={[0, elevation + 0.03, 0]} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.45} metalness={0.04} side={THREE.DoubleSide} />
    </mesh>
  );
}

function FurniturePiece({ kind, color, dims, position, rotation }: { kind: string; color: string; dims: { w: number; d: number; h: number }; position: [number, number, number]; rotation: number }) {
  const object = useMemo(() => buildFurniture(kind, color, dims), [kind, color, dims]);
  return <primitive object={object} position={position} rotation={[0, rotation, 0]} />;
}
