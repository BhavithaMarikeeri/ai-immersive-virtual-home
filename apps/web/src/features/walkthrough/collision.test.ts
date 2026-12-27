import { describe, expect, it } from 'vitest';
import { buildTemplate, polygonArea, type FurnitureInst, type PlanDocument, type Room, type Wall } from '@aih/shared';
import { findRoomRoute, getFloorSpec, resolveWalkCollision, roomInteriorPoint, stairHeightAt, validateFurniturePlacement } from './collision';

function placementFixture() {
  const base = buildTemplate('2bhk');
  const room = [...base.rooms].sort((a, b) => polygonArea(b.polygon) - polygonArea(a.polygon))[0];
  const center = roomInteriorPoint(room);
  const original = base.furniture.find((item) => item.floor === room.floor)!;
  const furniture: FurnitureInst = {
    ...original,
    roomId: room.id,
    floor: room.floor,
    dimensions: { w: 0.4, d: 0.4, h: 0.6 },
    position: { x: center.x, y: getFloorSpec(base, room.floor).elevation, z: center.z },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
  };
  const plan: PlanDocument = { ...base, rooms: [room], walls: [], columns: [], furniture: [furniture] };
  return { plan, room, furniture, center };
}

describe('walkthrough placement and navigation helpers', () => {
  it('validates a room-contained furniture transform and snaps it to the requested grid', () => {
    const { plan, furniture, center } = placementFixture();
    const result = validateFurniturePlacement(plan, furniture.id, {
      position: { ...furniture.position, x: center.x + 0.13, z: center.z + 0.13 },
      rotation: furniture.rotation,
      scale: furniture.scale,
    }, 0.25);

    expect(result.valid).toBe(true);
    expect(result.transform.position.x).toBeCloseTo(Math.round((center.x + 0.13) / 0.25) * 0.25);
    expect(result.transform.position.z).toBeCloseTo(Math.round((center.z + 0.13) / 0.25) * 0.25);
    expect(result.roomId).toBe(furniture.roomId);
  });

  it('rejects furniture outside rooms and overlapping furniture, walls, or columns', () => {
    const { plan, furniture, center } = placementFixture();
    const proposed = { position: furniture.position, rotation: furniture.rotation, scale: furniture.scale };
    expect(validateFurniturePlacement(plan, furniture.id, {
      ...proposed,
      position: { ...proposed.position, x: center.x + plan.plot.width + 20 },
    }, 0).reason).toBe('outside-room');

    const overlap: FurnitureInst = { ...furniture, id: 'other', position: { ...furniture.position } };
    expect(validateFurniturePlacement({ ...plan, furniture: [furniture, overlap] }, furniture.id, proposed, 0).reason).toBe('furniture');

    const wall: Wall = {
      ...plan.walls[0],
      id: 'placement-wall',
      a: { x: center.x - 1, y: center.z },
      b: { x: center.x + 1, y: center.z },
      thickness: 0.2,
      floor: furniture.floor,
      kind: 'wall',
    };
    expect(validateFurniturePlacement({ ...plan, walls: [wall] }, furniture.id, proposed, 0).reason).toBe('wall');

    const column = { id: 'placement-column', x: center.x, y: center.z, size: 0.5, floor: furniture.floor };
    expect(validateFurniturePlacement({ ...plan, columns: [column] }, furniture.id, proposed, 0).reason).toBe('column');
  });

  it('prevents fast movement from tunneling through a wall', () => {
    const { plan, furniture, center } = placementFixture();
    const wall: Wall = {
      ...plan.walls[0],
      id: 'walk-wall',
      a: { x: center.x, y: center.z - 2 },
      b: { x: center.x, y: center.z + 2 },
      thickness: 0.2,
      floor: furniture.floor,
      kind: 'wall',
      normal: { x: -1, y: 0 },
    };
    const resolved = resolveWalkCollision(
      { ...plan, walls: [wall], furniture: [] },
      { x: center.x - 1, z: center.z },
      { x: center.x + 1, z: center.z },
      furniture.floor,
      new Set(),
    );
    expect(resolved.x).toBeLessThan(center.x - 0.3);

    const doorPlan: PlanDocument = {
      ...plan,
      walls: [wall],
      furniture: [],
      openings: [{ id: 'walk-door', wallId: wall.id, kind: 'door', offset: 1.5, width: 1, height: 2.1, sill: 0, swing: 'left' }],
    };
    const throughOpenDoor = resolveWalkCollision(
      doorPlan,
      { x: center.x - 1, z: center.z },
      { x: center.x + 1, z: center.z },
      furniture.floor,
      new Set(['walk-door']),
    );
    expect(throughOpenDoor.x).toBeGreaterThan(center.x + 0.3);
  });

  it('routes only through actual door-connected rooms and computes stair elevation from plan floors', () => {
    const base = buildTemplate('duplex');
    const rooms: Room[] = base.rooms.slice(0, 3);
    const walls = [
      { ...base.walls[0], id: 'route-wall-1', roomIds: [rooms[0].id, rooms[1].id] },
      { ...base.walls[1], id: 'route-wall-2', roomIds: [rooms[1].id, rooms[2].id] },
    ];
    const plan: PlanDocument = {
      ...base,
      rooms,
      walls,
      openings: [
        { id: 'door-1', wallId: walls[0].id, kind: 'door', offset: 0, width: 0.9, height: 2.1, sill: 0, swing: 'left' },
        { id: 'door-2', wallId: walls[1].id, kind: 'door', offset: 0, width: 0.9, height: 2.1, sill: 0, swing: 'left' },
      ],
    };

    expect(findRoomRoute(plan, rooms[0].id, rooms[2].id)).toEqual(rooms.map((room) => room.id));
    expect(findRoomRoute({ ...plan, openings: [] }, rooms[0].id, rooms[2].id)).toBeNull();
    const stair = plan.stairs[0];
    expect(stairHeightAt(plan, stair.x + stair.w / 2, stair.y + stair.d / 2, getFloorSpec(plan, stair.floor).elevation)).not.toBeNull();

    const lower = { ...rooms[0], floor: 0, polygon: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] };
    const upper = { ...rooms[1], floor: 1, polygon: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] };
    const stairRoutePlan: PlanDocument = {
      ...plan,
      rooms: [lower, upper],
      openings: [],
      walls: [],
      stairs: [{ id: 'route-stair', x: 1, y: 1, w: 1, d: 1, floor: 0, steps: 16, direction: 'N' }],
    };
    expect(findRoomRoute(stairRoutePlan, lower.id, upper.id)).toEqual([lower.id, upper.id]);
  });
});