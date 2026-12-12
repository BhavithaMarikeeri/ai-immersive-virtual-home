import { closestOnSegment, dist, pointInPoly, type Opening, type PlanDocument, type Room } from '@aih/shared';

export function findRoomAt(plan: PlanDocument, x: number, z: number, floor: number): Room | null {
  return plan.rooms.find((r) => r.floor === floor && pointInPoly({ x, y: z }, r.polygon)) ?? null;
}

export function stairHeightAt(plan: PlanDocument, x: number, z: number, currentFloorY: number): number {
  for (const s of plan.stairs) {
    if (x >= s.x - 0.15 && x <= s.x + s.w + 0.15 && z >= s.y - 0.15 && z <= s.y + s.d + 0.15) {
      const base = s.floor * 3;
      if (Math.abs(currentFloorY - base) < 3.4) {
        const t = Math.max(0, Math.min(1, (z - s.y) / (s.d || 1)));
        return base + t * 3;
      }
    }
  }
  return currentFloorY;
}

export function nearestDoor(plan: PlanDocument, x: number, z: number, floor: number): { opening: Opening; distance: number } | null {
  let best: { opening: Opening; distance: number } | null = null;
  for (const wall of plan.walls.filter((w) => w.floor === floor)) {
    const len = dist(wall.a, wall.b) || 1;
    const dx = (wall.b.x - wall.a.x) / len;
    const dy = (wall.b.y - wall.a.y) / len;
    for (const o of plan.openings.filter((op) => op.wallId === wall.id && op.kind === 'door')) {
      const cx = wall.a.x + dx * (o.offset + o.width / 2);
      const cz = wall.a.y + dy * (o.offset + o.width / 2);
      const d = Math.hypot(x - cx, z - cz);
      if (d < 1.9 && (!best || d < best.distance)) {
        best = { opening: o, distance: d };
      }
    }
  }
  return best;
}

export function resolveWalkCollision(
  plan: PlanDocument,
  from: { x: number; z: number },
  to: { x: number; z: number },
  floor: number,
  openDoors: Set<string>,
  radius = 0.28,
): { x: number; z: number } {
  let nx = to.x;
  let nz = to.z;

  // Keep within exterior grounds
  nx = Math.max(-2.5, Math.min(plan.plot.width + 2.5, nx));
  nz = Math.max(-2.5, Math.min(plan.plot.depth + 4, nz));

  for (const wall of plan.walls.filter((w) => w.floor === floor && w.kind === 'wall')) {
    const hit = closestOnSegment({ x: nx, y: nz }, wall.a, wall.b);
    const minDist = radius + wall.thickness / 2;
    if (hit.d < minDist) {
      const len = dist(wall.a, wall.b) || 1;
      const along = hit.t * len;
      const insideOpenDoor = plan.openings.some(
        (o) =>
          o.wallId === wall.id &&
          o.kind === 'door' &&
          (openDoors.has(o.id) || o.entrance) &&
          along >= o.offset + 0.08 &&
          along <= o.offset + o.width - 0.08,
      );
      if (!insideOpenDoor) {
        const pushX = nx - hit.point.x;
        const pushZ = nz - hit.point.y;
        const pLen = Math.hypot(pushX, pushZ) || 0.001;
        nx = hit.point.x + (pushX / pLen) * minDist;
        nz = hit.point.y + (pushZ / pLen) * minDist;
      }
    }
  }

  // Light collision with large furniture (excluding rugs/lamps/curtains)
  for (const f of plan.furniture.filter((item) => item.floor === floor && item.procedural !== 'rug' && item.procedural !== 'lamp' && item.procedural !== 'curtain')) {
    const hw = (f.dimensions.w * f.scale.x) / 2 + radius * 0.6;
    const hd = (f.dimensions.d * f.scale.z) / 2 + radius * 0.6;
    if (Math.abs(nx - f.position.x) < hw && Math.abs(nz - f.position.z) < hd) {
      // Slide along whichever axis was closer to prior position
      if (Math.abs(from.x - f.position.x) >= hw) nx = from.x;
      else nz = from.z;
    }
  }

  return { x: nx, z: nz };
}
