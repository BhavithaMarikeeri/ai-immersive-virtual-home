import { closestOnSegment, dist, pointInPoly, type FloorSpec, type Opening, type PlanDocument, type Room } from '@aih/shared';

const NON_BLOCKING = new Set(['rug', 'lamp', 'fan', 'curtain', 'painting', 'mirror', 'pendant']);

export function getFloorSpec(plan: PlanDocument, level: number): FloorSpec {
  return plan.floors.find((floor) => floor.level === level) ?? {
    level,
    name: level === 0 ? 'Ground' : `Level ${level + 1}`,
    elevation: level * 3,
    height: 3,
  };
}

export function nearestFloorLevel(plan: PlanDocument, y: number): number {
  let best = plan.floors[0]?.level ?? 0;
  let bestDiff = Infinity;
  for (const floor of plan.floors) {
    const diff = Math.abs(y - floor.elevation);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = floor.level;
    }
  }
  return best;
}

export function findRoomAt(plan: PlanDocument, x: number, z: number, floor: number): Room | null {
  return plan.rooms.find((room) => room.floor === floor && pointInPoly({ x, y: z }, room.polygon)) ?? null;
}

/** Compute supported elevation from the actual floor heights and directional stair geometry. */
export function stairHeightAt(plan: PlanDocument, x: number, z: number, currentFloorY: number): number | null {
  for (const stair of plan.stairs) {
    if (x < stair.x - 0.15 || x > stair.x + stair.w + 0.15 || z < stair.y - 0.15 || z > stair.y + stair.d + 0.15) continue;
    const lower = getFloorSpec(plan, stair.floor);
    const upper = getFloorSpec(plan, stair.floor + 1);
    const span = Math.max(2.2, upper.elevation - lower.elevation);
    if (currentFloorY < lower.elevation - 0.6 || currentFloorY > upper.elevation + 0.6) continue;
    let progress = 0;
    if (stair.direction === 'S') progress = (z - stair.y) / (stair.d || 1);
    else if (stair.direction === 'N') progress = 1 - (z - stair.y) / (stair.d || 1);
    else if (stair.direction === 'E') progress = (x - stair.x) / (stair.w || 1);
    else if (stair.direction === 'W') progress = 1 - (x - stair.x) / (stair.w || 1);
    progress = Math.max(0, Math.min(1, progress));
    return lower.elevation + progress * span;
  }
  return null;
}

export function supportedFloorY(plan: PlanDocument, x: number, z: number, currentY: number): number {
  const onStair = stairHeightAt(plan, x, z, currentY);
  if (onStair !== null) return onStair;
  const level = nearestFloorLevel(plan, currentY);
  if (level === 0) return getFloorSpec(plan, 0).elevation;
  if (plan.rooms.some((room) => room.floor === level && pointInPoly({ x, y: z }, room.polygon))) {
    return getFloorSpec(plan, level).elevation;
  }
  for (let candidate = level - 1; candidate >= 0; candidate--) {
    if (candidate === 0 || plan.rooms.some((room) => room.floor === candidate && pointInPoly({ x, y: z }, room.polygon))) {
      return getFloorSpec(plan, candidate).elevation;
    }
  }
  return 0;
}

export function nearestDoor(plan: PlanDocument, x: number, z: number, floor: number): { opening: Opening; distance: number } | null {
  let best: { opening: Opening; distance: number } | null = null;
  for (const wall of plan.walls.filter((item) => item.floor === floor)) {
    const length = dist(wall.a, wall.b) || 1;
    const dx = (wall.b.x - wall.a.x) / length;
    const dz = (wall.b.y - wall.a.y) / length;
    for (const opening of plan.openings.filter((item) => item.wallId === wall.id && item.kind === 'door')) {
      const cx = wall.a.x + dx * (opening.offset + opening.width / 2);
      const cz = wall.a.y + dz * (opening.offset + opening.width / 2);
      const distance = Math.hypot(x - cx, z - cz);
      if (distance < 2.1 && (!best || distance < best.distance)) best = { opening, distance };
    }
  }
  return best;
}

/** Swept, substepped circle-vs-wall and rotated furniture collision with open-door pass-through. */
export function resolveWalkCollision(
  plan: PlanDocument,
  from: { x: number; z: number },
  to: { x: number; z: number },
  floor: number,
  openDoors: Set<string>,
  radius = 0.26,
): { x: number; z: number } {
  let x = from.x;
  let z = from.z;
  const floorWalls = plan.walls.filter((wall) => wall.floor === floor && wall.kind === 'wall');
  const floorFurniture = plan.furniture.filter((item) => item.floor === floor && !NON_BLOCKING.has(item.procedural));
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(distance / Math.max(0.08, radius * 0.5)));
  const stepX = (to.x - from.x) / steps;
  const stepZ = (to.z - from.z) / steps;

  for (let step = 0; step < steps; step++) {
    x = Math.max(-2.8, Math.min(plan.plot.width + 2.8, x + stepX));
    z = Math.max(-2.8, Math.min(plan.plot.depth + 4.2, z + stepZ));
    for (let pass = 0; pass < 2; pass++) {
      for (const wall of floorWalls) {
        const hit = closestOnSegment({ x, y: z }, wall.a, wall.b);
        const minDistance = radius + wall.thickness / 2;
        if (hit.d >= minDistance) continue;
        const length = dist(wall.a, wall.b) || 1;
        const along = hit.t * length;
        const insideOpenDoor = plan.openings.some((opening) =>
          opening.wallId === wall.id && opening.kind === 'door' && (openDoors.has(opening.id) || opening.entrance)
          && along >= opening.offset + 0.05 && along <= opening.offset + opening.width - 0.05,
        );
        if (insideOpenDoor) continue;
        const pushX = x - hit.point.x;
        const pushZ = z - hit.point.y;
        const pushLength = Math.hypot(pushX, pushZ);
        if (pushLength > 1e-4) {
          x = hit.point.x + (pushX / pushLength) * minDistance;
          z = hit.point.y + (pushZ / pushLength) * minDistance;
        } else {
          x += wall.normal.x * minDistance;
          z += wall.normal.y * minDistance;
        }
      }

      for (const furniture of floorFurniture) {
        const cos = Math.cos(furniture.rotation);
        const sin = Math.sin(furniture.rotation);
        const dx = x - furniture.position.x;
        const dz = z - furniture.position.z;
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        const halfWidth = (furniture.dimensions.w * furniture.scale.x) / 2 + radius * 0.65;
        const halfDepth = (furniture.dimensions.d * furniture.scale.z) / 2 + radius * 0.65;
        if (Math.abs(localX) >= halfWidth || Math.abs(localZ) >= halfDepth) continue;
        const penetrationX = halfWidth - Math.abs(localX);
        const penetrationZ = halfDepth - Math.abs(localZ);
        let resolvedX = localX;
        let resolvedZ = localZ;
        if (penetrationX < penetrationZ) resolvedX = localX >= 0 ? halfWidth : -halfWidth;
        else resolvedZ = localZ >= 0 ? halfDepth : -halfDepth;
        x = furniture.position.x + resolvedX * cos + resolvedZ * sin;
        z = furniture.position.z - resolvedX * sin + resolvedZ * cos;
      }
    }
  }
  return { x, z };
}

export interface FurnitureTransform {
  position: { x: number; y: number; z: number };
  rotation: number;
  scale: { x: number; y: number; z: number };
}

export type PlacementFailure = 'outside-room' | 'wall' | 'furniture' | 'column' | 'scale';

export interface PlacementValidation {
  valid: boolean;
  transform: FurnitureTransform;
  roomId?: string;
  reason?: PlacementFailure;
}

function furnitureFootprint(item: PlanDocument['furniture'][number], transform: FurnitureTransform): { x: number; z: number }[] {
  const halfWidth = (item.dimensions.w * transform.scale.x) / 2;
  const halfDepth = (item.dimensions.d * transform.scale.z) / 2;
  const cos = Math.cos(transform.rotation);
  const sin = Math.sin(transform.rotation);
  return [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]].map(([localX, localZ]) => ({
    x: transform.position.x + localX * cos + localZ * sin,
    z: transform.position.z - localX * sin + localZ * cos,
  }));
}

function polygonsOverlap(a: { x: number; z: number }[], b: { x: number; z: number }[]): boolean {
  const axes = [a, b].flatMap((polygon) => polygon.map((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const dx = next.x - point.x;
    const dz = next.z - point.z;
    const length = Math.hypot(dx, dz) || 1;
    return { x: -dz / length, z: dx / length };
  }));
  return axes.every((axis) => {
    const project = (polygon: { x: number; z: number }[]) => polygon.map((point) => point.x * axis.x + point.z * axis.z);
    const first = project(a);
    const second = project(b);
    return Math.max(...first) >= Math.min(...second) && Math.max(...second) >= Math.min(...first);
  });
}

function wallFootprint(wall: PlanDocument['walls'][number]): { x: number; z: number }[] {
  const dx = wall.b.x - wall.a.x;
  const dz = wall.b.y - wall.a.y;
  const length = Math.hypot(dx, dz) || 1;
  const nx = (-dz / length) * wall.thickness / 2;
  const nz = (dx / length) * wall.thickness / 2;
  return [
    { x: wall.a.x + nx, z: wall.a.y + nz },
    { x: wall.b.x + nx, z: wall.b.y + nz },
    { x: wall.b.x - nx, z: wall.b.y - nz },
    { x: wall.a.x - nx, z: wall.a.y - nz },
  ];
}

/** Validate a furniture transform in its actual room/floor and snap x/z to the requested grid. */
export function validateFurniturePlacement(
  plan: PlanDocument,
  furnitureId: string,
  proposed: FurnitureTransform,
  grid = 0.25,
): PlacementValidation {
  const item = plan.furniture.find((furniture) => furniture.id === furnitureId);
  const transform: FurnitureTransform = {
    ...proposed,
    position: {
      ...proposed.position,
      x: grid > 0 ? Math.round(proposed.position.x / grid) * grid : proposed.position.x,
      z: grid > 0 ? Math.round(proposed.position.z / grid) * grid : proposed.position.z,
    },
    scale: { ...proposed.scale },
  };
  if (!item) return { valid: false, transform, reason: 'outside-room' };
  if ([transform.scale.x, transform.scale.y, transform.scale.z].some((value) => !Number.isFinite(value) || value < 0.35 || value > 2.5)) {
    return { valid: false, transform, reason: 'scale' };
  }
  const room = plan.rooms.find((candidate) => candidate.id === item.roomId && candidate.floor === item.floor)
    ?? plan.rooms.find((candidate) => candidate.floor === item.floor && pointInPoly({ x: transform.position.x, y: transform.position.z }, candidate.polygon));
  if (!room) return { valid: false, transform, reason: 'outside-room' };

  const footprint = furnitureFootprint(item, transform);
  const samples = [
    ...footprint,
    ...footprint.map((point, index) => {
      const next = footprint[(index + 1) % footprint.length];
      return { x: (point.x + next.x) / 2, z: (point.z + next.z) / 2 };
    }),
    transform.position,
  ];
  if (samples.some((point) => !pointInPoly({ x: point.x, y: point.z }, room.polygon))) {
    return { valid: false, transform, roomId: room.id, reason: 'outside-room' };
  }
  if (plan.walls.some((wall) => wall.floor === item.floor && wall.kind === 'wall' && polygonsOverlap(footprint, wallFootprint(wall)))) {
    return { valid: false, transform, roomId: room.id, reason: 'wall' };
  }
  const blockers = plan.furniture.filter((other) =>
    other.id !== item.id && other.floor === item.floor && other.procedural !== 'rug' && item.procedural !== 'rug',
  );
  if (blockers.some((other) => polygonsOverlap(footprint, furnitureFootprint(other, {
    position: other.position,
    rotation: other.rotation,
    scale: other.scale,
  })))) return { valid: false, transform, roomId: room.id, reason: 'furniture' };

  const columnOverlap = plan.columns.some((column) => {
    if (column.floor !== item.floor) return false;
    const half = column.size / 2;
    return polygonsOverlap(footprint, [
      { x: column.x - half, z: column.y - half },
      { x: column.x + half, z: column.y - half },
      { x: column.x + half, z: column.y + half },
      { x: column.x - half, z: column.y + half },
    ]);
  });
  if (columnOverlap) return { valid: false, transform, roomId: room.id, reason: 'column' };
  return { valid: true, transform, roomId: room.id };
}

/** Return an interior destination even for rooms with concave polygons. */
export function roomInteriorPoint(room: Room): { x: number; z: number } {
  const average = room.polygon.reduce((point, vertex) => ({
    x: point.x + vertex.x / room.polygon.length,
    z: point.z + vertex.y / room.polygon.length,
  }), { x: 0, z: 0 });
  if (pointInPoly({ x: average.x, y: average.z }, room.polygon)) return average;
  for (let index = 1; index < room.polygon.length - 1; index++) {
    const a = room.polygon[0];
    const b = room.polygon[index];
    const c = room.polygon[index + 1];
    const candidate = { x: (a.x + b.x + c.x) / 3, z: (a.y + b.y + c.y) / 3 };
    if (pointInPoly({ x: candidate.x, y: candidate.z }, room.polygon)) return candidate;
  }
  return { x: room.polygon[0]?.x ?? 0, z: room.polygon[0]?.y ?? 0 };
}

/** Build room routes from actual door openings and stair connections in the plan. */
export function findRoomRoute(plan: PlanDocument, fromRoomId: string, toRoomId: string): string[] | null {
  if (fromRoomId === toRoomId) return [fromRoomId];
  const neighbors = new Map<string, Set<string>>();
  const connect = (a: string, b: string) => {
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    if (!neighbors.has(b)) neighbors.set(b, new Set());
    neighbors.get(a)?.add(b);
    neighbors.get(b)?.add(a);
  };
  for (const opening of plan.openings.filter((item) => item.kind === 'door')) {
    const wall = plan.walls.find((candidate) => candidate.id === opening.wallId);
    if (wall && wall.roomIds.length >= 2) connect(wall.roomIds[0], wall.roomIds[1]);
  }
  for (const stair of plan.stairs) {
    const center = { x: stair.x + stair.w / 2, z: stair.y + stair.d / 2 };
    const stairRooms = [stair.floor, stair.floor + 1].map((floor) => {
      const rooms = plan.rooms.filter((room) => room.floor === floor);
      return rooms.find((room) => pointInPoly({ x: center.x, y: center.z }, room.polygon))
        ?? rooms.find((room) => {
          const interior = roomInteriorPoint(room);
          return Math.hypot(interior.x - center.x, interior.z - center.z) <= Math.max(stair.w, stair.d) + 1.25;
        });
    });
    if (stairRooms[0] && stairRooms[1] && stairRooms[0].id !== stairRooms[1].id) {
      connect(stairRooms[0].id, stairRooms[1].id);
    }
  }

  const queue: string[][] = [[fromRoomId]];
  const visited = new Set([fromRoomId]);
  while (queue.length) {
    const route = queue.shift()!;
    const current = route[route.length - 1];
    for (const neighbor of neighbors.get(current) ?? []) {
      if (visited.has(neighbor)) continue;
      const next = [...route, neighbor];
      if (neighbor === toRoomId) return next;
      visited.add(neighbor);
      queue.push(next);
    }
  }
  return null;
}