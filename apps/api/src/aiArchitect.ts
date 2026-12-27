import { z } from 'zod';
import { log } from './log';
import {
  CATALOG,
  FLOOR_FINISHES,
  STYLE_PRESETS,
  analysePlan,
  bbox,
  closestOnSegment,
  dist,
  estimateCost,
  planDocumentSchema,
  pointInPoly,
  polygonArea,
  polygonsOverlapCount,
  rectPoly,
  syncWalls,
  validatePlan,
  uid,
  type PlanDocument,
  type StyleName,
} from '@aih/shared';

const hexColor = z.string().regex(/^#[\da-f]{6}$/i);
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('set-room-finish'), roomId: z.string().min(1).max(120), wall: hexColor.optional(), ceiling: hexColor.optional(), floor: z.string().max(40).optional() }),
  z.object({ type: z.literal('move-furniture'), furnitureId: z.string().min(1).max(120), x: z.number().finite(), z: z.number().finite(), rotation: z.number().finite().optional() }),
  z.object({ type: z.literal('resize-room'), roomId: z.string().min(1).max(120), adjacentRoomId: z.string().min(1).max(120).optional(), deltaM: z.number().finite().min(-4).max(4).optional() }),
  z.object({ type: z.literal('set-furniture-appearance'), furnitureId: z.string().min(1).max(120), color: hexColor.optional(), material: z.string().min(1).max(40).optional() }),
  z.object({ type: z.literal('replace-furniture'), furnitureId: z.string().min(1).max(120), catalogId: z.string().min(1).max(80) }),
  z.object({ type: z.literal('set-room-lighting'), roomId: z.string().min(1).max(120), intensity: z.number().min(0).max(2), color: hexColor.optional() }),
  z.object({ type: z.literal('add-light'), roomId: z.string().min(1).max(120), kind: z.enum(['ceiling', 'lamp', 'strip', 'spot']), x: z.number().finite().optional(), z: z.number().finite().optional(), intensity: z.number().min(0).max(2).default(0.8), color: hexColor.default('#FFF1D6') }),
  z.object({ type: z.literal('add-furniture'), catalogId: z.string().min(1).max(80), roomId: z.string().min(1).max(120), x: z.number().finite().optional(), z: z.number().finite().optional(), rotation: z.number().finite().optional() }),
  z.object({ type: z.literal('remove-furniture'), furnitureId: z.string().min(1).max(120) }),
  z.object({ type: z.literal('add-window'), roomId: z.string().min(1).max(120), wallId: z.string().min(1).max(120), width: z.number().positive().max(2.4).optional() }),
  z.object({ type: z.literal('set-style'), style: z.enum(['modern', 'contemporary', 'minimalist', 'industrial', 'traditional', 'scandinavian', 'mediterranean', 'luxury']) }),
  z.object({ type: z.literal('undo') }),
]);

const responseSchema = z.object({
  reply: z.string().trim().min(1).max(2400),
  intent: z.enum(['conversation', 'question', 'clarification', 'modification']),
  actions: z.array(actionSchema).max(12).default([]),
  furnitureChoice: z.object({
    action: z.enum(['add', 'replace']),
    roomId: z.string().min(1).max(120).optional(),
    furnitureId: z.string().min(1).max(120).optional(),
    catalogIds: z.array(z.string().min(1).max(80)).min(1).max(3),
  }).optional(),
});

export type ChatAction = z.infer<typeof actionSchema>;
export type ChatHistoryTurn = { role: 'user' | 'assistant'; text: string };
export type ChatSelection = { roomId?: string | null; furnitureId?: string | null; wallId?: string | null; floor?: number };
export type ChatCompletion = (prompt: string) => Promise<unknown | null>;

export interface ArchitectChatResult {
  text: string;
  intent: 'conversation' | 'question' | 'clarification' | 'modification';
  proposedPlan: PlanDocument | null;
  changes: string[];
  undo: boolean;
  source: 'groq' | 'offline';
  furnitureChoices?: FurnitureChoiceProposal[];
}

export interface FurnitureChoiceProposal {
  catalogId: string;
  name: string;
  category: string;
  price: number;
  plan: PlanDocument;
  changes: string[];
}

type Room = PlanDocument['rooms'][number];
type RoomTransfer = {
  room: Room;
  side: 'left' | 'right' | 'above' | 'below';
  axis: 'x' | 'y';
  shift: 1 | -1;
  maxTransferM: number;
  wallIds: string[];
};

const ROOM_EDGE_TOLERANCE = 0.03;
const MIN_ROOM_SIDE_M = 1.5;

function isAxisAlignedRectangle(room: Room): boolean {
  if (room.polygon.length !== 4) return false;
  const bounds = bbox(room.polygon);
  return room.polygon.every((point) =>
    (Math.abs(point.x - bounds.minX) < 1e-3 || Math.abs(point.x - bounds.maxX) < 1e-3)
    && (Math.abs(point.y - bounds.minY) < 1e-3 || Math.abs(point.y - bounds.maxY) < 1e-3));
}

function adjacentRoomOptions(plan: PlanDocument, roomId: string): RoomTransfer[] {
  const target = plan.rooms.find((room) => room.id === roomId);
  if (!target || !isAxisAlignedRectangle(target)) return [];
  const targetBounds = bbox(target.polygon);
  const options: RoomTransfer[] = [];
  for (const candidate of plan.rooms) {
    if (candidate.id === target.id || candidate.floor !== target.floor || !isAxisAlignedRectangle(candidate)) continue;
    const bounds = bbox(candidate.polygon);
    let side: RoomTransfer['side'] | null = null;
    let axis: RoomTransfer['axis'] = 'x';
    let shift: RoomTransfer['shift'] = 1;
    let donorSpan = 0;
    if (Math.abs(targetBounds.maxX - bounds.minX) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.minY - bounds.minY) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.maxY - bounds.maxY) <= ROOM_EDGE_TOLERANCE) {
      side = 'right'; axis = 'x'; shift = 1; donorSpan = bounds.w;
    } else if (Math.abs(targetBounds.minX - bounds.maxX) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.minY - bounds.minY) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.maxY - bounds.maxY) <= ROOM_EDGE_TOLERANCE) {
      side = 'left'; axis = 'x'; shift = -1; donorSpan = bounds.w;
    } else if (Math.abs(targetBounds.maxY - bounds.minY) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.minX - bounds.minX) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.maxX - bounds.maxX) <= ROOM_EDGE_TOLERANCE) {
      side = 'above'; axis = 'y'; shift = 1; donorSpan = bounds.h;
    } else if (Math.abs(targetBounds.minY - bounds.maxY) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.minX - bounds.minX) <= ROOM_EDGE_TOLERANCE
      && Math.abs(targetBounds.maxX - bounds.maxX) <= ROOM_EDGE_TOLERANCE) {
      side = 'below'; axis = 'y'; shift = -1; donorSpan = bounds.h;
    }
    if (!side) continue;
    const wallIds = plan.walls
      .filter((wall) => wall.floor === target.floor && wall.roomIds.includes(target.id) && wall.roomIds.includes(candidate.id))
      .map((wall) => wall.id);
    if (!wallIds.length) continue;
    options.push({ room: candidate, side, axis, shift, maxTransferM: Math.max(0, donorSpan - MIN_ROOM_SIDE_M), wallIds });
  }
  return options.filter((option) => option.maxTransferM > 0.05);
}

function rectangleLike(room: Room, bounds: ReturnType<typeof bbox>): Room {
  return { ...room, polygon: rectPoly(bounds.minX, bounds.minY, bounds.w, bounds.h) };
}

function buildRoomTransferCandidate(
  plan: PlanDocument,
  growingRoom: Room,
  shrinkingRoom: Room,
  option: RoomTransfer,
  transfer: number,
): PlanDocument {
  const targetBounds = bbox(growingRoom.polygon);
  const neighborBounds = bbox(shrinkingRoom.polygon);
  const updatedTarget = { ...targetBounds };
  const updatedNeighbor = { ...neighborBounds };
  const shift = option.shift * transfer;
  if (option.side === 'right') { updatedTarget.maxX += shift; updatedNeighbor.minX += shift; }
  else if (option.side === 'left') { updatedTarget.minX += shift; updatedNeighbor.maxX += shift; }
  else if (option.side === 'above') { updatedTarget.maxY += shift; updatedNeighbor.minY += shift; }
  else { updatedTarget.minY += shift; updatedNeighbor.maxY += shift; }

  const updatedRooms = plan.rooms.map((room) => room.id === growingRoom.id
    ? rectangleLike(room, { ...updatedTarget, w: updatedTarget.maxX - updatedTarget.minX, h: updatedTarget.maxY - updatedTarget.minY })
    : room.id === shrinkingRoom.id
      ? rectangleLike(room, { ...updatedNeighbor, w: updatedNeighbor.maxX - updatedNeighbor.minX, h: updatedNeighbor.maxY - updatedNeighbor.minY })
      : room);
  const rebuilt = syncWalls({ ...plan, rooms: updatedRooms });
  return { ...rebuilt, openings: remapOpeningsForRoomTransfer(plan, rebuilt.walls, growingRoom.id, shrinkingRoom.id) };
}

function furnitureFootprint(item: PlanDocument['furniture'][number]) {
  const radians = item.rotation;
  return {
    width: Math.abs(Math.cos(radians)) * item.dimensions.w * item.scale.x + Math.abs(Math.sin(radians)) * item.dimensions.d * item.scale.z,
    depth: Math.abs(Math.sin(radians)) * item.dimensions.w * item.scale.x + Math.abs(Math.cos(radians)) * item.dimensions.d * item.scale.z,
  };
}

function furnitureFitsRoom(item: PlanDocument['furniture'][number], room: Room): boolean {
  const bounds = bbox(room.polygon);
  const footprint = furnitureFootprint(item);
  const halfW = footprint.width / 2 + 0.04;
  const halfD = footprint.depth / 2 + 0.04;
  return item.position.x - halfW >= bounds.minX - 1e-3 && item.position.x + halfW <= bounds.maxX + 1e-3
    && item.position.z - halfD >= bounds.minY - 1e-3 && item.position.z + halfD <= bounds.maxY + 1e-3
    && pointInPoly({ x: item.position.x, y: item.position.z }, room.polygon);
}

function findSafeFurnitureRelocation(
  item: PlanDocument['furniture'][number],
  room: Room,
  plan: PlanDocument,
): PlanDocument['furniture'][number] | null {
  const bounds = bbox(room.polygon);
  const footprint = furnitureFootprint(item);
  const minX = bounds.minX + footprint.width / 2 + 0.04;
  const maxX = bounds.maxX - footprint.width / 2 - 0.04;
  const minZ = bounds.minY + footprint.depth / 2 + 0.04;
  const maxZ = bounds.maxY - footprint.depth / 2 - 0.04;
  if (minX > maxX || minZ > maxZ) return null;
  const candidates: Array<{ x: number; z: number; distance: number }> = [];
  const step = 0.15;
  for (let x = minX; x <= maxX + 1e-3; x += step) {
    for (let z = minZ; z <= maxZ + 1e-3; z += step) {
      candidates.push({ x, z, distance: Math.hypot(x - item.position.x, z - item.position.z) });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const position of candidates) {
    const relocated = { ...item, position: { ...item.position, x: position.x, z: position.z } };
    if (!furnitureFitsRoom(relocated, room)) continue;
    const candidate = { ...plan, furniture: plan.furniture.map((entry) => entry.id === item.id ? relocated : entry) };
    if (!introducesFurnitureOverlap(plan, candidate, item.id)) return relocated;
  }
  return null;
}

function openingCenter(opening: PlanDocument['openings'][number], wall: PlanDocument['walls'][number]) {
  const length = dist(wall.a, wall.b);
  const t = (opening.offset + opening.width / 2) / Math.max(length, 1e-6);
  return { x: wall.a.x + (wall.b.x - wall.a.x) * t, y: wall.a.y + (wall.b.y - wall.a.y) * t };
}

function remapOpeningsForRoomTransfer(
  plan: PlanDocument,
  nextWalls: PlanDocument['walls'],
  growingRoomId: string,
  shrinkingRoomId: string,
): PlanDocument['openings'] {
  const remapped = plan.openings.map((opening) => {
    const oldWall = plan.walls.find((wall) => wall.id === opening.wallId);
    if (!oldWall) throw new Error('Cannot resize safely because an existing opening has no wall reference.');
    const sameManualWall = oldWall.manual ? nextWalls.find((wall) => wall.id === oldWall.id) : undefined;
    if (sameManualWall) return { ...opening, wallId: sameManualWall.id };

    const movedSharedWall = oldWall.roomIds.includes(growingRoomId) && oldWall.roomIds.includes(shrinkingRoomId);
    const oldLength = dist(oldWall.a, oldWall.b);
    let candidate: PlanDocument['walls'][number] | undefined;
    let offset = opening.offset;
    if (movedSharedWall) {
      candidate = nextWalls.find((wall) => wall.floor === oldWall.floor && wall.kind === oldWall.kind
        && wall.roomIds.length === oldWall.roomIds.length && oldWall.roomIds.every((id) => wall.roomIds.includes(id)));
      if (!candidate) throw new Error('Cannot resize safely because the shared wall could not be rebuilt.');
      const newLength = dist(candidate.a, candidate.b);
      offset = (opening.offset + opening.width / 2) / Math.max(oldLength, 1e-6) * newLength - opening.width / 2;
    } else {
      const center = openingCenter(opening, oldWall);
      const oldVector = { x: oldWall.b.x - oldWall.a.x, y: oldWall.b.y - oldWall.a.y };
      const oldCenterLine = Math.hypot(oldVector.x, oldVector.y) || 1;
      const ranked = nextWalls.filter((wall) => wall.floor === oldWall.floor && wall.kind === oldWall.kind
        && wall.roomIds.length === oldWall.roomIds.length && wall.roomIds.every((id) => oldWall.roomIds.includes(id)))
        .map((wall) => {
          const vector = { x: wall.b.x - wall.a.x, y: wall.b.y - wall.a.y };
          const length = Math.hypot(vector.x, vector.y) || 1;
          const parallel = Math.abs((oldVector.x * vector.x + oldVector.y * vector.y) / (oldCenterLine * length));
          const projection = closestOnSegment(center, wall.a, wall.b);
          return { wall, projection, score: projection.d + (parallel < 0.995 ? 100 : 0) };
        })
        .filter((entry) => entry.score < 0.08)
        .sort((a, b) => a.score - b.score);
      const fittingCandidate = ranked.map((entry) => {
        const length = dist(entry.wall.a, entry.wall.b);
        const projectedOffset = entry.projection.t * length - opening.width / 2;
        const minOffset = 0.06;
        const maxOffset = length - opening.width - 0.06;
        const adjustedOffset = Math.min(maxOffset, Math.max(minOffset, projectedOffset));
        return { ...entry, adjustedOffset, canFit: maxOffset >= minOffset && Math.abs(adjustedOffset - projectedOffset) <= 0.3 };
      }).find((entry) => entry.canFit);
      candidate = fittingCandidate?.wall;
      if (fittingCandidate) offset = fittingCandidate.adjustedOffset;
      if (!candidate) throw new Error(`Cannot resize safely because an existing ${opening.kind} would lose its wall.`);
    }
    const length = dist(candidate.a, candidate.b);
    if (offset < 0.06 || offset + opening.width > length - 0.06) {
      throw new Error(`Cannot resize safely because an existing ${opening.kind} would not fit the rebuilt wall.`);
    }
    return { ...opening, wallId: candidate.id, offset };
  });

  for (const wall of nextWalls) {
    const openings = remapped.filter((opening) => opening.wallId === wall.id).sort((a, b) => a.offset - b.offset);
    for (let index = 1; index < openings.length; index += 1) {
      if (openings[index].offset < openings[index - 1].offset + openings[index - 1].width + 0.02) {
        throw new Error('Cannot resize safely because openings would overlap on a wall.');
      }
    }
  }
  return remapped;
}

function applyRoomTransfer(plan: PlanDocument, requestedRoomId: string, requestedAdjacentId: string | undefined, deltaM: number | undefined): { plan: PlanDocument; changes: string[] } {
  const requestedRoom = plan.rooms.find((room) => room.id === requestedRoomId);
  if (!requestedRoom) throw new Error('The room to resize is not present in this project.');
  if (!isAxisAlignedRectangle(requestedRoom)) throw new Error('This room shape cannot yet be resized automatically; use the 2D editor for this geometry.');

  const growsRequested = (deltaM ?? 0.55) >= 0;
  const growingId = growsRequested ? requestedRoomId : requestedAdjacentId ?? '';
  const shrinkingId = growsRequested ? requestedAdjacentId ?? '' : requestedRoomId;
  if (!growingId || !shrinkingId) throw new Error('I could not identify an adjacent room area to transfer.');
  const options = adjacentRoomOptions(plan, growingId);
  const selected = options.find((option) => option.room.id === shrinkingId);
  const option = selected ?? (requestedAdjacentId ? undefined : options.sort((a, b) => b.maxTransferM - a.maxTransferM)[0]);
  if (!option) throw new Error('There is no safe full shared wall with enough space to resize this room.');
  const growingRoom = plan.rooms.find((room) => room.id === growingId);
  const shrinkingRoom = option.room;
  if (!growingRoom) throw new Error('The neighboring room no longer exists.');
  if (plan.walls.some((wall) => wall.manual && (wall.roomIds.includes(growingRoom.id) || wall.roomIds.includes(shrinkingRoom.id)))) {
    throw new Error('This resize touches a manually edited wall; use the 2D editor so its custom geometry is not lost.');
  }
  const requestedTransfer = Math.min(Math.abs(deltaM ?? 0.55) || 0.55, option.maxTransferM);
  let safeTransfer = 0;
  let safeCandidate: PlanDocument | undefined;
  let lower = 0;
  let upper = requestedTransfer;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const mid = (lower + upper) / 2;
    try {
      safeCandidate = buildRoomTransferCandidate(plan, growingRoom, shrinkingRoom, option, mid);
      safeTransfer = mid;
      lower = mid;
    } catch {
      upper = mid;
    }
  }
  if (!safeCandidate || safeTransfer < 0.1) throw new Error('The adjacent room has no meaningful safe area to transfer while preserving its existing doors and windows.');
  const oldTargetArea = polygonArea(requestedRoom.polygon);
  const oldNeighborArea = polygonArea(shrinkingRoom.polygon);
  let proposal = safeCandidate;
  const roomById = new Map(proposal.rooms.map((room) => [room.id, room]));
  for (const item of [...proposal.furniture]) {
    const originalRoom = item.roomId ? plan.rooms.find((room) => room.id === item.roomId) : plan.rooms.find((room) => room.floor === item.floor && pointInPoly({ x: item.position.x, y: item.position.z }, room.polygon));
    if (!originalRoom || (originalRoom.id !== growingRoom.id && originalRoom.id !== shrinkingRoom.id)
      || furnitureFitsRoom(item, roomById.get(originalRoom.id) as Room)) continue;
    if (originalRoom.id !== shrinkingRoom.id || item.locked) {
      throw new Error(`Cannot resize safely because ${item.name} would no longer fit in ${roomById.get(originalRoom.id)?.name ?? 'its room'}.`);
    }
    const relocated = findSafeFurnitureRelocation(item, roomById.get(shrinkingRoom.id) as Room, proposal);
    if (!relocated) throw new Error(`Cannot resize safely because ${item.name} cannot be repositioned without leaving its room or colliding.`);
    const candidate = { ...proposal, furniture: proposal.furniture.map((entry) => entry.id === item.id ? relocated : entry) };
    proposal = candidate;
  }
  for (const light of proposal.lights) {
    if (light.roomId === growingRoom.id || light.roomId === shrinkingRoom.id) {
      const room = roomById.get(light.roomId);
      if (!room || !pointInPoly({ x: light.position.x, y: light.position.z }, room.polygon)) {
        throw new Error(`Cannot resize safely because a light would fall outside ${room?.name ?? 'its room'}.`);
      }
    }
  }
  for (const stair of proposal.stairs) {
    const center = { x: stair.x + stair.w / 2, y: stair.y + stair.d / 2 };
    const originalRoom = plan.rooms.find((room) => room.floor === stair.floor && pointInPoly(center, room.polygon));
    if (!originalRoom || (originalRoom.id !== growingRoom.id && originalRoom.id !== shrinkingRoom.id)) continue;
    const room = roomById.get(originalRoom.id);
    const bounds = room ? bbox(room.polygon) : null;
    if (!bounds || stair.x < bounds.minX - 1e-3 || stair.y < bounds.minY - 1e-3
      || stair.x + stair.w > bounds.maxX + 1e-3 || stair.y + stair.d > bounds.maxY + 1e-3) {
      throw new Error(`Cannot resize safely because the stair footprint would no longer fit in ${originalRoom.name}.`);
    }
  }
  for (const column of proposal.columns) {
    const originalRoom = plan.rooms.find((room) => room.floor === column.floor && pointInPoly({ x: column.x, y: column.y }, room.polygon));
    if (!originalRoom || (originalRoom.id !== growingRoom.id && originalRoom.id !== shrinkingRoom.id)) continue;
    const room = roomById.get(originalRoom.id);
    const bounds = room ? bbox(room.polygon) : null;
    const radius = column.size / 2;
    if (!bounds || column.x - radius < bounds.minX - 1e-3 || column.x + radius > bounds.maxX + 1e-3
      || column.y - radius < bounds.minY - 1e-3 || column.y + radius > bounds.maxY + 1e-3) {
      throw new Error(`Cannot resize safely because a structural column would be outside ${originalRoom.name}.`);
    }
  }
  const boundsBefore = new Map<number, ReturnType<typeof bbox>>();
  const boundsAfter = new Map<number, ReturnType<typeof bbox>>();
  for (const floor of plan.floors) {
    const beforeRooms = plan.rooms.filter((room) => room.floor === floor.level);
    const afterRooms = proposal.rooms.filter((room) => room.floor === floor.level);
    if (!beforeRooms.length && !afterRooms.length) continue;
    if (!beforeRooms.length || !afterRooms.length) throw new Error('The proposed resize would alter the outside house footprint.');
    if (beforeRooms.length) boundsBefore.set(floor.level, bbox(beforeRooms.flatMap((room) => room.polygon)));
    if (afterRooms.length) boundsAfter.set(floor.level, bbox(afterRooms.flatMap((room) => room.polygon)));
    const beforeArea = beforeRooms.reduce((sum, room) => sum + polygonArea(room.polygon), 0);
    const afterArea = afterRooms.reduce((sum, room) => sum + polygonArea(room.polygon), 0);
    const before = boundsBefore.get(floor.level);
    const after = boundsAfter.get(floor.level);
    if (!before || !after || Math.abs(beforeArea - afterArea) > 0.02
      || Math.abs(before.minX - after.minX) > 0.02 || Math.abs(before.minY - after.minY) > 0.02
      || Math.abs(before.maxX - after.maxX) > 0.02 || Math.abs(before.maxY - after.maxY) > 0.02) {
      throw new Error('The proposed resize would alter the outside house footprint.');
    }
  }
  for (let i = 0; i < proposal.rooms.length; i += 1) {
    const room = proposal.rooms[i];
    const bounds = bbox(room.polygon);
    if ((room.id === growingRoom.id || room.id === shrinkingRoom.id)
      && (Math.min(bounds.w, bounds.h) < MIN_ROOM_SIDE_M - 1e-3 || polygonArea(room.polygon) < 1.8)) {
      throw new Error(`${room.name} would be too small after the resize.`);
    }
  }
  const overlapsBefore = polygonsOverlapCount(plan.rooms.map((room) => room.polygon), plan.rooms.map((room) => room.floor));
  const overlapsAfter = polygonsOverlapCount(proposal.rooms.map((room) => room.polygon), proposal.rooms.map((room) => room.floor));
  if (overlapsAfter > overlapsBefore) {
    throw new Error('The proposed room geometry would overlap another room.');
  }
  const resizedTarget = roomById.get(requestedRoomId) as Room;
  const resizedNeighbor = roomById.get(shrinkingRoom.id) as Room;
  const describe = (room: Room, oldArea: number) => {
    const bounds = bbox(room.polygon);
    return `${room.name}: ${oldArea.toFixed(1)} → ${polygonArea(room.polygon).toFixed(1)} m² (${bounds.w.toFixed(1)} × ${bounds.h.toFixed(1)} m)`;
  };
  return {
    plan: proposal,
    changes: [describe(resizedTarget, oldTargetArea), describe(resizedNeighbor, oldNeighborArea)],
  };
}

function compactContext(plan: PlanDocument, projectId: string, selection: ChatSelection, contextHint: string): string {
  const roomById = new Map(plan.rooms.map((room) => [room.id, room.name]));
  const selectedFurniture = selection.furnitureId ? plan.furniture.find((item) => item.id === selection.furnitureId) : undefined;
  const words = new Set(contextHint.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const mentionedRooms = plan.rooms.filter((room) => words.has(room.type.toLowerCase())
    || room.name.toLowerCase().split(/\s+/).some((part) => words.has(part)));
  const mentionedFurniture = plan.furniture.filter((item) => words.has(item.name.toLowerCase())
    || item.name.toLowerCase().split(/[^a-z0-9]+/).some((part) => part.length > 2 && words.has(part)));
  const focusedRoomIds = new Set<string>([
    ...mentionedRooms.map((room) => room.id),
    ...mentionedFurniture.map((item) => item.roomId).filter((roomId): roomId is string => Boolean(roomId)),
    ...(selection.roomId ? [selection.roomId] : []),
    ...(selectedFurniture?.roomId ? [selectedFurniture.roomId] : []),
  ]);
  for (const roomId of [...focusedRoomIds]) {
    for (const option of adjacentRoomOptions(plan, roomId)) focusedRoomIds.add(option.room.id);
  }
  const addOrReplaceFurniture = /\b(add|replace|swap|substitute|new|another|put|place|furnish|include|bring|want|need|different)\b/i.test(contextHint);
  const focusWallIds = new Set(plan.walls
    .filter((wall) => wall.roomIds.length === 1 && wall.roomIds.some((roomId) => focusedRoomIds.has(roomId)))
    .map((wall) => wall.id));
  const analysis = addOrReplaceFurniture ? undefined : analysePlan(plan);
  const cost = addOrReplaceFurniture ? undefined : estimateCost(plan);
  const context = {
    projectId,
    planId: plan.id,
    projectName: plan.name,
    plotMeters: plan.plot,
    floors: plan.floors,
    style: plan.style,
    selected: {
      room: selection.roomId ? { id: selection.roomId, name: roomById.get(selection.roomId) } : null,
      furniture: selection.furnitureId ? plan.furniture.find((item) => item.id === selection.furnitureId) ?? null : null,
      wallId: selection.wallId ?? null,
      floor: selection.floor ?? 0,
    },
    rooms: plan.rooms.slice(0, 160).map((room) => {
      const areaM2 = Math.round(Math.abs(room.polygon.reduce((sum, p, i, poly) => {
        const next = poly[(i + 1) % poly.length];
        return sum + p.x * next.y - next.x * p.y;
      }, 0) / 2) * 100) / 100;
      const detailed = focusedRoomIds.has(room.id);
      return {
        id: room.id, name: room.name, type: room.type, floor: room.floor, areaM2,
        ...(!addOrReplaceFurniture ? { materials: room.materials } : {}),
        ...(detailed ? {
          polygon: room.polygon,
          bounds: bbox(room.polygon),
          ...(!addOrReplaceFurniture ? { resizeOptions: adjacentRoomOptions(plan, room.id).map((option) => ({
            roomId: option.room.id, name: option.room.name, side: option.side,
            currentAreaM2: Number(polygonArea(option.room.polygon).toFixed(2)),
            maxTransferM: Number(option.maxTransferM.toFixed(2)),
            sharedWallIds: option.wallIds,
          })) } : {}),
        } : {}),
      };
    }),
    ...(!addOrReplaceFurniture ? { walls: plan.walls.filter((wall) => focusWallIds.has(wall.id)).slice(0, 300).map((wall) => ({
      id: wall.id, a: wall.a, b: wall.b, floor: wall.floor, kind: wall.kind,
      roomIds: wall.roomIds, lengthM: Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y),
    })) } : {}),
    ...(!addOrReplaceFurniture ? { openings: plan.openings.filter((opening) => focusWallIds.has(opening.wallId)).slice(0, 200).map((opening) => ({
      wallId: opening.wallId, kind: opening.kind,
      widthM: opening.width, offsetM: opening.offset,
    })) } : {}),
    furniture: plan.furniture.filter((item) => (item.roomId ? focusedRoomIds.has(item.roomId) : false)
      || item.id === selection.furnitureId || mentionedFurniture.some((mentioned) => mentioned.id === item.id)).slice(0, 200).map((item) => ({
      id: item.id, catalogId: item.catalogId, name: item.name, category: item.category,
      roomId: item.roomId, floor: item.floor, position: item.position, rotation: item.rotation,
      dimensionsM: item.dimensions, scale: item.scale, material: item.material, color: item.color, locked: item.locked,
      supportedMaterials: CATALOG.find((catalogItem) => catalogItem.sku === item.catalogId)?.materials ?? [],
    })),
    ...(!addOrReplaceFurniture ? { lights: plan.lights.filter((light) => (light.roomId ? focusedRoomIds.has(light.roomId) : false)).slice(0, 100) } : {}),
    ...(!addOrReplaceFurniture && analysis ? { analysis: {
      scores: {
        spaceEfficiency: analysis.spaceEfficiency, circulation: analysis.circulation,
        sunlight: analysis.sunlight, ventilation: analysis.ventilation,
        accessibility: analysis.accessibility, privacy: analysis.privacy, vastu: analysis.vastuScore,
      },
      issues: analysis.issues.slice(0, 8),
      suggestions: analysis.suggestions.slice(0, 8).map(({ id, title, detail, command }) => ({ id, title, detail: detail.slice(0, 240), command })),
    } } : {}),
    ...(!addOrReplaceFurniture && cost ? { costEstimate: {
      builtUpSqft: Math.round(cost.builtUpSqft), total: Math.round(cost.total),
      budget: cost.budget, overBudget: cost.overBudget,
      lines: cost.lines.slice(0, 8).map(({ key, label, amount }) => ({ key, label, amount: Math.round(amount) })),
      saveTips: cost.saveTips.slice(0, 3),
    } } : {}),
    ...(addOrReplaceFurniture ? {
      availableCatalog: CATALOG.map((item) => ({ sku: item.sku, name: item.name, category: item.category, styles: item.styleTags, footprintM: { w: item.dimensions.w, d: item.dimensions.d } })),
    } : {}),
    ...(!addOrReplaceFurniture ? { availableFloorMaterials: FLOOR_FINISHES.map((finish) => ({ id: finish.id, label: finish.label })) } : {}),
    capabilities: ['expand or shrink an existing rectangular room by transferring area across a full shared wall into/from an adjacent room, preserving the outside footprint, openings, and furniture', 'room wall/ceiling paint and floor finish', 'move/rotate/replace/add/remove unlocked catalog furniture', 'change catalog furniture color/material', 'adjust existing room lights or add a light', 'add a window to an existing exterior room wall', 'apply a supported whole-home style preset', 'undo the most recent edit'],
  };
  return JSON.stringify(context);
}

function describeAction(action: ChatAction, plan: PlanDocument): string {
  const room = 'roomId' in action ? plan.rooms.find((r) => r.id === action.roomId)?.name : undefined;
  if (action.type === 'set-room-finish') return `Update finishes in ${room ?? 'the selected room'}`;
  if (action.type === 'move-furniture') return `Move ${plan.furniture.find((f) => f.id === action.furnitureId)?.name ?? 'furniture'} in the current layout`;
  if (action.type === 'resize-room') return `Resize ${plan.rooms.find((r) => r.id === action.roomId)?.name ?? 'room'} using adjacent floor area`;
  if (action.type === 'set-furniture-appearance') return `Update the finish on ${plan.furniture.find((f) => f.id === action.furnitureId)?.name ?? 'furniture'}`;
  if (action.type === 'replace-furniture') return `Replace ${plan.furniture.find((f) => f.id === action.furnitureId)?.name ?? 'furniture'} with ${CATALOG.find((c) => c.sku === action.catalogId)?.name ?? 'a catalog item'}`;
  if (action.type === 'set-room-lighting' || action.type === 'add-light') return `${action.type === 'add-light' ? 'Add lighting to' : 'Adjust lighting in'} ${room ?? 'the selected room'}`;
  if (action.type === 'add-furniture') return `Add ${CATALOG.find((c) => c.sku === action.catalogId)?.name ?? 'catalog furniture'} to ${room ?? 'the selected room'}`;
  if (action.type === 'remove-furniture') return `Remove ${plan.furniture.find((f) => f.id === action.furnitureId)?.name ?? 'furniture'}`;
  if (action.type === 'add-window') return `Add a window to ${room ?? 'the selected room'}`;
  if (action.type === 'set-style') return `Apply the ${action.style} style across the home`;
  return 'Undo the most recent edit';
}

function classifyActionFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/no meaningful safe area|no safe full shared wall|opening would|openings would overlap/i.test(message)) return 'resize_blocked_by_openings_or_minimum_space';
  if (/cannot be repositioned|would no longer fit|light would fall outside|stair footprint|structural column/i.test(message)) return 'resize_blocked_by_contents';
  if (/outside house footprint|overlap another room|disconnect one or more rooms/i.test(message)) return 'plan_geometry_validation';
  if (/does not fit|position overlaps|replacement item/i.test(message)) return 'furniture_geometry_validation';
  if (/not supported|unavailable|missing or locked/i.test(message)) return 'unsupported_or_unavailable_entity';
  return 'action_validation';
}

function roomForFurniture(plan: PlanDocument, roomId: string) {
  return plan.rooms.find((room) => room.id === roomId);
}

function fitsRoom(plan: PlanDocument, roomId: string, x: number, z: number, width: number, depth: number): boolean {
  const room = roomForFurniture(plan, roomId);
  if (!room) return false;
  const bounds = bbox(room.polygon);
  const rectangular = room.polygon.length === 4 && room.polygon.every((point) =>
    (Math.abs(point.x - bounds.minX) < 1e-3 || Math.abs(point.x - bounds.maxX) < 1e-3)
    && (Math.abs(point.y - bounds.minY) < 1e-3 || Math.abs(point.y - bounds.maxY) < 1e-3));
  if (!rectangular) return false;
  const halfW = width / 2;
  const halfD = depth / 2;
  return pointInPoly({ x, y: z }, room.polygon)
    && x - halfW >= bounds.minX + 0.02 && x + halfW <= bounds.maxX - 0.02
    && z - halfD >= bounds.minY + 0.02 && z + halfD <= bounds.maxY - 0.02;
}

function findDefaultFurniturePosition(
  plan: PlanDocument,
  room: Room,
  dimensions: { w: number; d: number },
): { x: number; z: number } | null {
  const bounds = bbox(room.polygon);
  const axisCandidates = (min: number, max: number, halfSize: number): number[] => {
    const low = min + halfSize + 0.02;
    const high = max - halfSize - 0.02;
    if (low > high) return [];
    const center = (low + high) / 2;
    return [...new Set([center, low, high, center - (high - low) * 0.25, center + (high - low) * 0.25])];
  };
  const xs = axisCandidates(bounds.minX, bounds.maxX, dimensions.w / 2);
  const zs = axisCandidates(bounds.minY, bounds.maxY, dimensions.d / 2);
  for (const z of zs) {
    for (const x of xs) {
      if (!fitsRoom(plan, room.id, x, z, dimensions.w, dimensions.d)) continue;
      const candidateItem = {
        id: '__placement_candidate__', floor: room.floor, procedural: '',
        dimensions: { ...dimensions, h: 0 }, scale: { x: 1, y: 1, z: 1 },
        position: { x, y: 0, z }, rotation: 0,
      } as PlanDocument['furniture'][number];
      const candidate = { ...plan, furniture: [...plan.furniture, candidateItem] };
      if (!introducesFurnitureOverlap(plan, candidate, candidateItem.id)) return { x, z };
    }
  }
  return null;
}

function overlapMeasure(a: PlanDocument['furniture'][number], b: PlanDocument['furniture'][number]): number {
  if (a.floor !== b.floor || a.procedural === 'rug' || b.procedural === 'rug') return 0;
  const x = (a.dimensions.w * a.scale.x + b.dimensions.w * b.scale.x) * 0.44 - Math.abs(a.position.x - b.position.x);
  const z = (a.dimensions.d * a.scale.z + b.dimensions.d * b.scale.z) * 0.44 - Math.abs(a.position.z - b.position.z);
  return x > 0 && z > 0 ? x * z : 0;
}

function introducesFurnitureOverlap(before: PlanDocument, after: PlanDocument, changedId: string): boolean {
  const changed = after.furniture.find((item) => item.id === changedId);
  if (!changed) return false;
  const previousById = new Map(before.furniture.map((item) => [item.id, item]));
  return after.furniture.some((other) => {
    if (other.id === changedId) return false;
    const currentOverlap = overlapMeasure(changed, other);
    if (!currentOverlap) return false;
    const previousChanged = previousById.get(changedId);
    const previousOther = previousById.get(other.id);
    const previousOverlap = previousChanged && previousOther ? overlapMeasure(previousChanged, previousOther) : 0;
    return currentOverlap > previousOverlap + 0.01;
  });
}

function executeActions(plan: PlanDocument, actions: ChatAction[]): PlanDocument {
  let next = plan;
  for (const action of actions) {
    if (action.type === 'undo') throw new Error('Undo cannot be combined with proposed edits.');
    if (action.type === 'resize-room') {
      next = applyRoomTransfer(next, action.roomId, action.adjacentRoomId, action.deltaM).plan;
      continue;
    }
    if (action.type === 'set-room-finish') {
      if (!action.wall && !action.ceiling && !action.floor) throw new Error('The proposed finish change is empty.');
      const room = next.rooms.find((item) => item.id === action.roomId);
      if (!room) throw new Error('The proposed room is not in this project.');
      if (action.floor && !FLOOR_FINISHES.some((item) => item.id === action.floor)) throw new Error('The proposed floor finish is not supported.');
      next = { ...next, rooms: next.rooms.map((item) => item.id !== room.id ? item : {
        ...item,
        materials: { ...item.materials, ...(action.wall ? { wall: action.wall } : {}), ...(action.ceiling ? { ceiling: action.ceiling } : {}), ...(action.floor ? { floor: action.floor } : {}) },
      }) };
      continue;
    }
    if (action.type === 'set-style') {
      const preset = STYLE_PRESETS[action.style as StyleName];
      next = {
        ...next,
        style: action.style,
        rooms: next.rooms.map((room) => ({
          ...room,
          materials: { wall: preset.wall, floor: room.type === 'bathroom' ? 'tile-blue' : preset.floor, ceiling: preset.ceiling },
        })),
      };
      continue;
    }
    if (action.type === 'set-furniture-appearance') {
      const item = next.furniture.find((furniture) => furniture.id === action.furnitureId);
      const catalog = item ? CATALOG.find((entry) => entry.sku === item.catalogId) : undefined;
      if (!item || item.locked || !catalog) throw new Error('The selected furniture is missing, locked, or not linked to a supported catalog item.');
      if (!action.color && !action.material) throw new Error('The furniture finish change is empty.');
      if (action.material && !catalog.materials.includes(action.material)) throw new Error('That material is not available for this catalog item.');
      next = { ...next, furniture: next.furniture.map((furniture) => furniture.id === item.id ? {
        ...furniture, ...(action.color ? { color: action.color } : {}), ...(action.material ? { material: action.material } : {}),
      } : furniture) };
      continue;
    }
    if (action.type === 'set-room-lighting') {
      if (!next.rooms.some((room) => room.id === action.roomId)) throw new Error('The proposed lighting room is not in this project.');
      const roomLights = next.lights.filter((light) => light.roomId === action.roomId);
      if (!roomLights.length) throw new Error('There is no existing fixture in this room to adjust; I can add a supported light instead.');
      next = { ...next, lights: next.lights.map((light) => light.roomId === action.roomId ? {
        ...light, intensity: action.intensity, ...(action.color ? { color: action.color } : {}), enabled: action.intensity > 0,
      } : light) };
      continue;
    }
    if (action.type === 'add-light') {
      const room = roomForFurniture(next, action.roomId);
      if (!room) throw new Error('The proposed lighting room is not in this project.');
      const bounds = bbox(room.polygon);
      const x = action.x ?? (bounds.minX + bounds.maxX) / 2;
      const z = action.z ?? (bounds.minY + bounds.maxY) / 2;
      if (!pointInPoly({ x, y: z }, room.polygon)) throw new Error('The proposed light position is outside the selected room.');
      const floor = next.floors.find((item) => item.level === room.floor);
      const added = {
        id: uid('light'), type: action.kind, floor: room.floor, roomId: room.id,
        position: { x, y: (floor?.elevation ?? 0) + (floor?.height ?? 3) - 0.12, z },
        intensity: action.intensity, color: action.color, temperature: 3000, enabled: true,
      };
      next = { ...next, lights: [...next.lights, added] };
      continue;
    }
    if (action.type === 'move-furniture') {
      const item = next.furniture.find((furniture) => furniture.id === action.furnitureId);
      if (!item || item.locked) throw new Error('That furniture item is missing or locked.');
      const room = next.rooms.find((candidate) => candidate.id === item.roomId && candidate.floor === item.floor);
      const moved = { ...item, rotation: action.rotation ?? item.rotation, position: { ...item.position, x: action.x, z: action.z } };
      if (!room || !fitsRoom(next, room.id, action.x, action.z, moved.dimensions.w * moved.scale.x, moved.dimensions.d * moved.scale.z)) {
        throw new Error(`The proposed position does not fit inside ${room?.name ?? 'the furniture room'}.`);
      }
      const candidate = { ...next, furniture: next.furniture.map((furniture) => furniture.id === item.id ? moved : furniture) };
      if (introducesFurnitureOverlap(next, candidate, item.id)) throw new Error('The proposed furniture position overlaps another item.');
      next = candidate;
      continue;
    }
    if (action.type === 'replace-furniture') {
      const item = next.furniture.find((furniture) => furniture.id === action.furnitureId);
      const catalog = CATALOG.find((entry) => entry.sku === action.catalogId);
      if (!item || item.locked || !catalog) throw new Error('The selected furniture or catalog replacement is unavailable.');
      const replacement = {
        ...item, catalogId: catalog.sku, name: catalog.name, category: catalog.category,
        procedural: catalog.procedural, dimensions: { ...catalog.dimensions }, material: catalog.materials[0] ?? item.material,
        color: catalog.color, price: catalog.price,
      };
      const room = item.roomId ? roomForFurniture(next, item.roomId) : undefined;
      const candidate = { ...next, furniture: next.furniture.map((furniture) => furniture.id === item.id ? replacement : furniture) };
      if (!room || !fitsRoom(candidate, room.id, replacement.position.x, replacement.position.z, replacement.dimensions.w * replacement.scale.x, replacement.dimensions.d * replacement.scale.z)
        || introducesFurnitureOverlap(next, candidate, item.id)) throw new Error('The replacement item does not fit safely in its current room.');
      next = candidate;
      continue;
    }
    if (action.type === 'add-furniture') {
      const catalog = CATALOG.find((entry) => entry.sku === action.catalogId);
      const room = roomForFurniture(next, action.roomId);
      if (!catalog || !room) throw new Error('The proposed furniture or room does not exist in this project/catalog.');
      const bounds = bbox(room.polygon);
      const defaultPosition = action.x === undefined && action.z === undefined
        ? findDefaultFurniturePosition(next, room, catalog.dimensions)
        : null;
      const x = action.x ?? defaultPosition?.x ?? (bounds.minX + bounds.maxX) / 2;
      const z = action.z ?? defaultPosition?.z ?? (bounds.minY + bounds.maxY) / 2;
      if (action.x === undefined && action.z === undefined && !defaultPosition) {
        throw new Error(`The ${catalog.name} does not fit safely in ${room.name}.`);
      }
      const floor = next.floors.find((item) => item.level === room.floor);
      const added = {
        id: uid('fur'), catalogId: catalog.sku, name: catalog.name, category: catalog.category,
        procedural: catalog.procedural, floor: room.floor, roomId: room.id,
        position: { x, y: floor?.elevation ?? 0, z }, rotation: action.rotation ?? 0,
        scale: { x: 1, y: 1, z: 1 }, dimensions: { ...catalog.dimensions },
        material: catalog.materials[0] ?? 'wood', color: catalog.color, price: catalog.price, locked: false,
      };
      const candidate = { ...next, furniture: [...next.furniture, added] };
      if (!fitsRoom(next, room.id, x, z, added.dimensions.w, added.dimensions.d) || introducesFurnitureOverlap(next, candidate, added.id)) {
        throw new Error(`The ${catalog.name} does not fit safely at the proposed location in ${room.name}.`);
      }
      next = candidate;
      continue;
    }
    if (action.type === 'remove-furniture') {
      const item = next.furniture.find((furniture) => furniture.id === action.furnitureId);
      if (!item || item.locked) throw new Error('That furniture item is missing or locked.');
      next = { ...next, furniture: next.furniture.filter((furniture) => furniture.id !== item.id) };
      continue;
    }
    if (action.type === 'add-window') {
      const room = roomForFurniture(next, action.roomId);
      const wall = next.walls.find((candidate) => candidate.id === action.wallId);
      if (!room || !wall || wall.kind !== 'wall' || wall.floor !== room.floor || wall.roomIds.length !== 1 || !wall.roomIds.includes(room.id)) {
        throw new Error('A window can only be added to a verified exterior wall of the selected room.');
      }
      const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
      const width = Math.min(action.width ?? 1.2, length - 0.24);
      if (width < 0.6 || next.openings.some((opening) => opening.wallId === wall.id && opening.offset < (length + width) / 2 && opening.offset + opening.width > (length - width) / 2)) {
        throw new Error('There is not enough clear wall space for a safe window.');
      }
      next = { ...next, openings: [...next.openings, { id: uid('win'), wallId: wall.id, kind: 'window', offset: (length - width) / 2, width, height: 1.2, sill: 0.9, swing: 'left' }] };
      continue;
    }
  }
  return next;
}

function roomAndWallSummary(plan: PlanDocument, action: ChatAction, proposal?: PlanDocument): string {
  const roomName = 'roomId' in action ? plan.rooms.find((room) => room.id === action.roomId)?.name : undefined;
  const wallName = action.type === 'set-room-finish' ? action.wall : undefined;
  if (action.type === 'set-room-finish') {
    const finishes = [action.wall ? `wall paint ${action.wall}` : '', action.ceiling ? `ceiling ${action.ceiling}` : '', action.floor ? `floor ${action.floor}` : ''].filter(Boolean).join(', ');
    return `${roomName}: ${finishes}`;
  }
  if (action.type === 'resize-room' && proposal) {
    const change = (before?: Room, after?: Room) => {
      if (!before || !after) return '';
      const beforeBounds = bbox(before.polygon);
      const afterBounds = bbox(after.polygon);
      return `${after.name}: ${polygonArea(before.polygon).toFixed(1)} → ${polygonArea(after.polygon).toFixed(1)} m² (${beforeBounds.w.toFixed(1)} × ${beforeBounds.h.toFixed(1)} → ${afterBounds.w.toFixed(1)} × ${afterBounds.h.toFixed(1)} m)`;
    };
    const affected = proposal.rooms.flatMap((after) => {
      const before = plan.rooms.find((room) => room.id === after.id);
      return before && Math.abs(polygonArea(before.polygon) - polygonArea(after.polygon)) > 0.02 ? [change(before, after)] : [];
    });
    const movedFurniture = plan.furniture.filter((before) => {
      const after = proposal.furniture.find((item) => item.id === before.id);
      return after && (Math.abs(after.position.x - before.position.x) > 1e-3 || Math.abs(after.position.z - before.position.z) > 1e-3);
    }).map((item) => item.name);
    const relocationNote = movedFurniture.length ? `; repositioned ${movedFurniture.join(', ')} to keep it inside its room` : '';
    return affected.length ? `${affected.join('; ')}${relocationNote}` : describeAction(action, plan);
  }
  return describeAction(action, plan) + (wallName ? ` (${wallName})` : '');
}

export async function interpretHomeChat(
  input: {
    message: string;
    plan: PlanDocument;
    projectId: string;
    lang: 'en' | 'kn';
    history?: ChatHistoryTurn[];
    selection?: ChatSelection;
  },
  complete: ChatCompletion,
): Promise<ArchitectChatResult> {
  const checkedPlan = planDocumentSchema.safeParse(input.plan);
  if (!checkedPlan.success) throw new Error('The current project plan failed validation; no changes were proposed.');
  const plan = checkedPlan.data as unknown as PlanDocument;
  const hasCompleteRooms = plan.rooms.every((room) => room.materials && typeof room.materials.wall === 'string' && typeof room.materials.floor === 'string' && typeof room.materials.ceiling === 'string');
  const hasCompleteFurniture = plan.furniture.every((item) => item.position && Number.isFinite(item.position.x) && Number.isFinite(item.position.z)
    && item.dimensions && Number.isFinite(item.dimensions.w) && Number.isFinite(item.dimensions.d)
    && item.scale && Number.isFinite(item.scale.x) && Number.isFinite(item.scale.z));
  const hasCompleteWalls = plan.walls.every((wall) => Array.isArray(wall.roomIds) && wall.a && wall.b && Number.isFinite(wall.floor));
  const hasCompleteLights = Array.isArray(plan.lights) && plan.lights.every((light) => light.position && Number.isFinite(light.position.x) && Number.isFinite(light.position.z));
  if (!hasCompleteRooms || !hasCompleteFurniture || !hasCompleteWalls || !hasCompleteLights) throw new Error('The current project is missing room, wall, furniture, or lighting details needed for safe edits.');
  const message = input.message.trim().slice(0, 2000);
  if (!message) throw new Error('Type a question or design request to continue.');

  const validHistory = (input.history ?? []).slice(-12).map((turn) => ({
    role: turn.role,
    text: turn.text.slice(0, 1200),
  }));
  const selection = input.selection ?? {};
  const prompt = [
    'You are the conversational AI Architect inside an existing home-design editor. Understand natural, misspelled, abbreviated, incomplete, multi-action and follow-up English. This is a home-design conversation, not a command parser.',
    'Use only the supplied current project snapshot. Resolve room/object references from its actual IDs and names. Never invent rooms, dimensions, furniture, catalog items, walls or existing facts. The user is not required to use any syntax or template.',
    'Return JSON with reply, intent, and actions. For general questions/conversation, return no actions and answer from the supplied snapshot or say what cannot be determined. If the request is ambiguous or needs a missing preference, ask one natural follow-up question and return no actions. For modifications, use only the listed action schemas/capabilities and exact project IDs/catalog SKUs. Multiple compatible actions may be returned together. Do not claim edits have already been applied; the client stages every edit for preview and user confirmation.',
    'Do not guess room choice when several plausible matches exist. Interpret relative movement from the user wording and coordinates; plan x increases east/right and plan y (furniture z) increases north/up. Prefer a clarifying question if orientation/location is not grounded. Never propose an invalid/fabricated object. Destructive removal and architectural changes are always confirmation-required.',
    'For a request to make a room larger or smaller, use resize-room {type:"resize-room",roomId,adjacentRoomId?,deltaM?}. Choose roomId from the current snapshot, and for explicit wording like “into dining” use that exact adjacentRoomId. The amount is a relative shared-wall transfer in meters (default 0.55m); positive deltaM expands roomId and takes area from adjacentRoomId, negative deltaM shrinks roomId and gives that area to adjacentRoomId. For a simple enlargement or shrink with only one clear feasible neighbor, select that supported resizeOptions entry; if multiple equally plausible neighbors exist and user did not specify, ask one question. The listed maxTransferM is a width-only ceiling; the executor may safely cap the actual shift further to preserve existing openings, contents, and minimum room size, and the preview will report the actual measurements. Never change the exterior footprint or invent coordinates. This tool preserves shared-wall topology and openings; the executor rejects shapes or contents it cannot preserve safely.',
    'Furniture rules: For an add request, use the explicitly named room; for “here/this room” prefer the selected room. Return no actions and a furnitureChoice object {action:"add",roomId,catalogIds:[...]} with up to 3 distinct suitable availableCatalog SKUs. Do not invent IDs or coordinates; the editor will choose a safe default position and show a preview after the user selects an option. If the room is unclear, ask one short question instead. For a replacement request, resolve the selected or uniquely named unlocked item and return a furnitureChoice {action:"replace",furnitureId,catalogIds:[...]} with up to 3 suitable alternatives; do not replace until the user picks one. For removal, identify the selected or uniquely matching item and return one remove-furniture action; if multiple items could match, ask one short clarification and return no actions. Never remove or add without the user applying the preview.',
    'Action schemas: set-room-finish {type,roomId,wall?,ceiling?,floor?}; move-furniture {type,furnitureId,x,z,rotation?}; resize-room {type,roomId,adjacentRoomId?,deltaM?}; set-furniture-appearance {type,furnitureId,color?,material?}; replace-furniture {type,furnitureId,catalogId}; set-room-lighting {type,roomId,intensity,color?}; add-light {type,roomId,kind,x?,z?,intensity?,color?}; add-furniture {type,catalogId,roomId,x?,z?,rotation?}; remove-furniture {type,furnitureId}; add-window {type,roomId,wallId,width?}; set-style {type,style}; undo {type}. Wall/ceiling/furniture/light colors must be #RRGGBB; floor and furniture materials must be supported by the current item; catalog IDs must come from availableCatalog; styles must be supported. Actions are validated and rejected atomically if unsafe.',
    `Language: ${input.lang}. Current request: ${message}`,
    `Recent conversation: ${JSON.stringify(validHistory)}`,
    `Current project snapshot: ${compactContext(plan, input.projectId, selection, [message, ...validHistory.filter((turn) => turn.role === 'user').map((turn) => turn.text)].join(' '))}`,
    'Return strict JSON only, e.g. {"reply":"...","intent":"modification","actions":[...]}.',
  ].join('\n\n');

  const raw = await complete(prompt);
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) {
    if (raw == null) {
      log.debug({ stage: 'ai_architect_completion', category: 'completion_unavailable' }, 'No structured response was available for validation');
    } else {
      log.warn({ stage: 'ai_architect_response_validation', category: 'schema_rejected', issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), code: issue.code })) }, 'AI Architect response did not match the expected JSON schema');
    }
    return {
      text: 'I could not safely interpret that against the current home plan, so I have not changed anything. Please try again with a little more detail or ask me to clarify.',
      intent: 'clarification', proposedPlan: null, changes: [], undo: false, source: 'offline',
    };
  }
  const response = parsed.data;
  if (response.furnitureChoice) {
    const request = response.furnitureChoice;
    const room = request.roomId ? plan.rooms.find((candidate) => candidate.id === request.roomId) : undefined;
    const targetFurniture = request.furnitureId ? plan.furniture.find((item) => item.id === request.furnitureId) : undefined;
    if (response.actions.length || response.intent !== 'modification'
      || (request.action === 'add' && !room)
      || (request.action === 'replace' && (!targetFurniture || targetFurniture.locked))) {
      return { text: 'I could not identify a safe room or furniture item for those options. Please select the room or item, then try again.', intent: 'clarification', proposedPlan: null, changes: [], undo: false, source: 'groq' };
    }
    const furnitureChoices: FurnitureChoiceProposal[] = [];
    for (const catalogId of [...new Set(request.catalogIds)].slice(0, 3)) {
      const catalogItem = CATALOG.find((item) => item.sku === catalogId);
      if (!catalogItem) continue;
      try {
        const action: ChatAction = request.action === 'add'
          ? { type: 'add-furniture', catalogId, roomId: room!.id }
          : { type: 'replace-furniture', catalogId, furnitureId: targetFurniture!.id };
        const proposal = executeActions(plan, [action]);
        const checkedProposal = planDocumentSchema.safeParse(proposal);
        if (!checkedProposal.success) continue;
        const proposalPlan = checkedProposal.data as unknown as PlanDocument;
        const nextCheck = validatePlan(proposalPlan);
        const currentCheck = validatePlan(plan);
        if (nextCheck.overlaps > currentCheck.overlaps || nextCheck.unreachable.length > currentCheck.unreachable.length) continue;
        const targetRoomName = room?.name ?? plan.rooms.find((candidate) => candidate.id === targetFurniture?.roomId)?.name ?? 'the selected room';
        furnitureChoices.push({
          catalogId,
          name: catalogItem.name,
          category: catalogItem.category,
          price: catalogItem.price,
          plan: proposalPlan,
          changes: [request.action === 'add' ? `Add ${catalogItem.name} to ${targetRoomName}` : `Replace ${targetFurniture!.name} with ${catalogItem.name}`],
        });
      } catch {
        // Ignore catalog options that do not safely fit; keep any valid alternatives.
      }
    }
    if (!furnitureChoices.length) {
      return { text: 'I could not find an option that fits safely. Try a smaller item or select a different room.', intent: 'clarification', proposedPlan: null, changes: [], undo: false, source: 'groq' };
    }
    return {
      text: `${response.reply} Choose an option to preview; nothing changes until you apply it.`,
      intent: 'modification', proposedPlan: null, changes: [], undo: false, source: 'groq', furnitureChoices,
    };
  }
  if (response.actions.length && response.intent !== 'modification') {
    return { text: 'I interpreted that as a question or clarification, so I have not made an edit. Tell me if you would like me to prepare a change preview.', intent: response.intent, proposedPlan: null, changes: [], undo: false, source: 'groq' };
  }
  if (response.actions.some((action) => action.type === 'undo')) {
    if (response.actions.length !== 1) {
      return { text: 'I can undo the last edit, but I cannot combine undo with other proposed changes. Nothing was changed.', intent: 'clarification', proposedPlan: null, changes: [], undo: false, source: 'groq' };
    }
    return { text: response.reply, intent: 'modification', proposedPlan: null, changes: [], undo: true, source: 'groq' };
  }
  if (!response.actions.length) {
    const text = response.intent === 'modification'
      ? `${response.reply}\n\nNo edit was applied or saved. If you want, I can prepare a preview for a supported change.`
      : response.reply;
    return { text, intent: response.intent, proposedPlan: null, changes: [], undo: false, source: 'groq' };
  }
  try {
    const proposal = executeActions(plan, response.actions);
    const validated = planDocumentSchema.safeParse(proposal);
    if (!validated.success) throw new Error('The proposal did not match the home plan schema.');
    const proposalPlan = validated.data as unknown as PlanDocument;
    const planCheck = validatePlan(proposalPlan);
    const currentCheck = validatePlan(plan);
    const introducedOverlap = planCheck.overlaps > currentCheck.overlaps;
    if (introducedOverlap) throw new Error('The proposal would create overlapping rooms.');
    if (planCheck.unreachable.length > currentCheck.unreachable.length) throw new Error('The proposal would disconnect one or more rooms.');
    const changes = response.actions.map((action) => roomAndWallSummary(plan, action, proposalPlan));
    const resizeLimits = response.actions.flatMap((action) => {
      if (action.type !== 'resize-room') return [];
      const before = plan.rooms.find((room) => room.id === action.roomId);
      const after = proposalPlan.rooms.find((room) => room.id === action.roomId);
      if (!before || !after) return [];
      const beforeBounds = bbox(before.polygon);
      const afterBounds = bbox(after.polygon);
      const actual = Math.max(Math.abs(afterBounds.w - beforeBounds.w), Math.abs(afterBounds.h - beforeBounds.h));
      const requested = Math.abs(action.deltaM ?? 0.55);
      return actual + 0.02 < requested
        ? [`The requested ${requested.toFixed(2)} m shift was safely limited to ${actual.toFixed(2)} m to preserve openings, room size, and contents.`]
        : [];
    });
    return {
      text: `${response.reply}${resizeLimits.length ? `\n\n${resizeLimits.join('\n')}` : ''}\n\nI have staged these changes for preview only; nothing is saved until you apply them.`,
      intent: 'modification', proposedPlan: proposalPlan, changes, undo: false, source: 'groq',
    };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : 'The proposed change did not pass safety checks.';
    log.warn({ stage: 'ai_architect_action_validation', category: 'proposal_rejected', reasonCategory: classifyActionFailure(error), actionTypes: response.actions.map((action) => action.type) }, 'AI Architect proposal failed the safe action executor');
    return { text: `${messageText} I have not changed or saved the project.`, intent: 'clarification', proposedPlan: null, changes: [], undo: false, source: 'groq' };
  }
}

export function proposedPlanForTesting(plan: PlanDocument, actions: unknown[]): PlanDocument {
  const parsed = z.array(actionSchema).max(12).parse(actions);
  return executeActions(plan, parsed);
}
