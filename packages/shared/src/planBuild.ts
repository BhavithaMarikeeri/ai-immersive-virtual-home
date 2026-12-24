
import { catalogBySku } from './catalog';
import { add, bbox, closestOnSegment, coverageRatio, dist, ensureCCW, mul, norm, outwardNormal, pointInPoly, polygonsOverlapCount, rectPoly, sub } from './geometry';
import { uid } from './ids';
import { LETTER_NAME, STYLE_PRESETS } from './styles';
import type {
  Facing,
  FloorSpec,
  FurnitureInst,
  GenerateInput,
  LightInst,
  Opening,
  PlanDocument,
  Room,
  RoomType,
  Stair,
  StyleName,
  Vec2,
  Wall,
} from './types';

const FLOOR_H = 3;

const LAYOUTS: Record<string, string[]> = {
  studio: ['LLLK', 'LLLK', 'LLLB', 'LLLB'],
  bhk1: ['LLLLDK', 'LLLLDK', 'LLLLDK', 'LLLLDK', 'MMMMBB', 'MMMMBB'],
  bhk2: ['LLLLLLDDKK', 'LLLLLLDDKK', 'LLLLLLDDKK', 'LLLLLLDDKK', 'MMMBBNNHHS', 'MMMBBNNHHS'],
  bhk2vastu: ['MMMLLLLKKK', 'MMMLLLLKKK', 'BBBLLLLUUU', 'NNNDDDPPPP', 'NNNDDDPPPP', 'NNNDDDPPPP'],
  bhk3: [
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'MMMMBBNNNHHU',
    'MMMMBBNNNHHU',
    'QQQQJJSSHHPP',
    'QQQQJJSSHHPP',
  ],
  vastu: [
    'MMMMLLLLLLKK',
    'MMMMLLLLLLKK',
    'MMMMLLLLLLKK',
    'BBBBLLLLLLUU',
    'BBBBLLLLLLUU',
    'NNNNDDDQQQPP',
    'NNNNDDDQQQPP',
    'NNNNDDDQQQPP',
  ],
  bhk4: [
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'LLLLLLDDDKKK',
    'MMMMBBNNNHHS',
    'MMMMBBNNNHHS',
    'RRRRJJQQQQPP',
    'RRRRJJQQQQPP',
  ],
};

interface CellRoom {
  letter: string;
  type: RoomType;
  name: string;
  nameKn: string;
  c: number;
  r: number;
  cw: number;
  rh: number;
}

export function pickLayoutKey(bhk: number, vastu: boolean): string {
  if (vastu && bhk >= 3) return 'vastu';
  if (vastu && bhk === 2) return 'bhk2vastu';
  if (bhk <= 0) return 'studio';
  if (bhk === 1) return 'bhk1';
  if (bhk === 2) return 'bhk2';
  if (bhk === 3) return 'bhk3';
  return 'bhk4';
}

export function cellsFromGrid(rows: string[]): CellRoom[] {
  const R = rows.length;
  const C = rows[0]?.length ?? 0;
  const used = rows.map((row) => row.split('').map(() => false));
  const out: CellRoom[] = [];

  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (used[r][c]) continue;

      const letter = rows[r][c];
      const meta = LETTER_NAME[letter] ?? LETTER_NAME.C;

      let cw = 1;
      while (c + cw < C && !used[r][c + cw] && rows[r][c + cw] === letter) cw += 1;

      let rh = 1;
      outer: while (r + rh < R) {
        for (let k = 0; k < cw; k++) {
          if (used[r + rh][c + k] || rows[r + rh][c + k] !== letter) break outer;
        }
        rh += 1;
      }

      for (let i = 0; i < rh; i++) {
        for (let k = 0; k < cw; k++) used[r + i][c + k] = true;
      }

      out.push({
        letter,
        type: meta.type,
        name: meta.en,
        nameKn: meta.kn,
        c,
        r,
        cw,
        rh,
      });
    }
  }

  return out;
}

function facingVector(facing: Facing): Vec2 {
  if (facing === 'N') return { x: 0, y: 1 };
  if (facing === 'S') return { x: 0, y: -1 };
  if (facing === 'E') return { x: 1, y: 0 };
  return { x: -1, y: 0 };
}

function rotateRooms(
  rooms: Room[],
  facing: Facing,
  width: number,
  depth: number,
): { rooms: Room[]; width: number; depth: number } {
  const turns = { S: 0, E: 1, N: 2, W: 3 }[facing];
  if (!turns) return { rooms, width, depth };

  const cx = width / 2;
  const cy = depth / 2;
  const ang = (turns * Math.PI) / 2;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const spun = rooms.map((room) => ({
    ...room,
    polygon: room.polygon.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const x = cx + dx * cos - dy * sin;
      const y = cy + dx * sin + dy * cos;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);

      return { x, y };
    }),
  }));

  return {
    rooms: spun.map((room) => ({
      ...room,
      polygon: ensureCCW(
        room.polygon.map((p) => ({
          x: p.x - minX,
          y: p.y - minY,
        })),
      ),
    })),
    width: maxX - minX,
    depth: maxY - minY,
  };
}

function roomsFromCells(
  cells: CellRoom[],
  width: number,
  depth: number,
  floor: number,
  style: StyleName,
): Room[] {
  const cols = cells.reduce((m, c) => Math.max(m, c.c + c.cw), 0);
  const rows = cells.reduce((m, c) => Math.max(m, c.r + c.rh), 0);
  const preset = STYLE_PRESETS[style];

  return cells.map((cell) => {
    const x = (cell.c / cols) * width;
    const y = (cell.r / rows) * depth;
    const w = (cell.cw / cols) * width;
    const h = (cell.rh / rows) * depth;

    const floorMat =
      cell.type === 'bathroom'
        ? 'tile-blue'
        : cell.type === 'kitchen'
          ? 'granite'
          : preset.floor;

    return {
      id: uid('room'),
      name: cell.name,
      nameKn: cell.nameKn,
      type: cell.type,
      polygon: ensureCCW(rectPoly(x, y, w, h)),
      floor,
      materials: {
        wall: preset.wall,
        floor: floorMat,
        ceiling: preset.ceiling,
      },
    };
  });
}

function q(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function edgeKey(a: Vec2, b: Vec2, floor: number): string {
  const ka = `${q(a.x)},${q(a.y)}`;
  const kb = `${q(b.x)},${q(b.y)}`;
  return ka < kb
    ? `${floor}|${ka}|${kb}`
    : `${floor}|${kb}|${ka}`;
}

interface EdgeGroup {
  a: Vec2;
  b: Vec2;
  floor: number;
  roomIds: string[];
  balcony: boolean;
}

function lexStart(a: Vec2, b: Vec2): { a: Vec2; b: Vec2 } {
  if (a.x < b.x - 1e-6 || (Math.abs(a.x - b.x) < 1e-6 && a.y <= b.y)) {
    return { a, b };
  }
  return { a: b, b: a };
}

export function deriveWalls(
  rooms: Room[],
  floors: FloorSpec[],
  facing: Facing = 'S',
): {
  walls: Wall[];
  openings: Opening[];
  entrance: PlanDocument['entrance'];
} {
  const floorVertices = new Map<number, Vec2[]>();

  for (const room of rooms) {
    const list = floorVertices.get(room.floor) ?? [];
    for (const p of room.polygon) list.push(p);
    floorVertices.set(room.floor, list);
  }

  const groups = new Map<string, EdgeGroup>();

  for (const room of rooms) {
    const poly = room.polygon;
    const spec = floors.find((f) => f.level === room.floor);
    const base = spec?.elevation ?? room.floor * FLOOR_H;
    void base;

    const verts = floorVertices.get(room.floor) ?? [];

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const edgeLen = dist(a, b);

      if (edgeLen < 0.05) continue;

      // Split collinear edges at T-junctions.
      const ts: number[] = [0, 1];
      const ab = sub(b, a);

      for (const v of verts) {
        const hit = closestOnSegment(v, a, b);
        if (hit.d < 1e-3 && hit.t > 0.01 && hit.t < 0.99) {
          ts.push(hit.t);
        }
      }

      ts.sort((x, y) => x - y);

      const uniqueTs: number[] = [0];

      for (const t of ts) {
        if (t - uniqueTs[uniqueTs.length - 1] > 0.01) {
          uniqueTs.push(t);
        }
      }

      if (1 - uniqueTs[uniqueTs.length - 1] <= 0.01) {
        uniqueTs[uniqueTs.length - 1] = 1;
      } else {
        uniqueTs.push(1);
      }

      for (let k = 0; k < uniqueTs.length - 1; k++) {
        const sa = add(a, mul(ab, uniqueTs[k]));
        const sb = add(a, mul(ab, uniqueTs[k + 1]));

        if (dist(sa, sb) < 0.05) continue;

        const key = edgeKey(sa, sb, room.floor);
        const ordered = lexStart(sa, sb);

        const g = groups.get(key) ?? {
          a: ordered.a,
          b: ordered.b,
          floor: room.floor,
          roomIds: [],
          balcony: true,
        };

        if (!g.roomIds.includes(room.id)) g.roomIds.push(room.id);
        if (room.type !== 'balcony') g.balcony = false;

        groups.set(key, g);
      }
    }
  }

  const walls: Wall[] = [];

  for (const g of groups.values()) {
    const floor = floors.find((f) => f.level === g.floor);
    const exterior = g.roomIds.length < 2;
    const railing = exterior && g.balcony;

    const mid = {
      x: (g.a.x + g.b.x) / 2,
      y: (g.a.y + g.b.y) / 2,
    };

    const owner = rooms.find((r) => r.id === g.roomIds[0]);

    let normal = outwardNormal(g.a, g.b);

    if (
      owner &&
      pointInPoly(
        {
          x: mid.x + normal.x * 0.2,
          y: mid.y + normal.y * 0.2,
        },
        owner.polygon,
      )
    ) {
      normal = mul(normal, -1);
    }

    walls.push({
      id: uid('wall'),
      a: g.a,
      b: g.b,
      thickness: exterior ? 0.23 : 0.12,
      height: railing ? 1.05 : (floor?.height ?? FLOOR_H),
      floor: g.floor,
      base: floor?.elevation ?? g.floor * FLOOR_H,
      kind: railing ? 'railing' : 'wall',
      manual: false,
      roomIds: g.roomIds,
      normal,
    });
  }

  const openings: Opening[] = [];
  let entrance: PlanDocument['entrance'] = null;
  let bestDot = -Infinity;
  let entranceWall: Wall | null = null;

  const living =
    rooms.find((r) => r.type === 'living' && r.floor === 0) ??
    rooms.find((r) => r.floor === 0) ??
    rooms[0];

  const face = facingVector(facing);

  for (const wall of walls) {
    const length = dist(wall.a, wall.b);

    if (wall.roomIds.length >= 2 && length > 0.85 && wall.kind === 'wall') {
      const width = Math.min(0.9, Math.max(0.75, length - 0.25));
      openings.push(doorOn(wall, width, false));
    }

    if (
      wall.roomIds.length === 1 &&
      living &&
      wall.roomIds[0] === living.id &&
      wall.kind === 'wall'
    ) {
      const align = wall.normal.x * face.x + wall.normal.y * face.y;

      if (align > bestDot && length > 0.9) {
        bestDot = align;
        entranceWall = wall;
      }
    }
  }

  if (entranceWall) {
    const width = Math.min(1.05, dist(entranceWall.a, entranceWall.b) - 0.3);
    const door = doorOn(entranceWall, Math.max(0.8, width), true);
    openings.push(door);

    const dir = norm(sub(entranceWall.b, entranceWall.a));

    const center = {
      x: entranceWall.a.x + dir.x * (door.offset + door.width / 2),
      y: entranceWall.a.y + dir.y * (door.offset + door.width / 2),
    };

    entrance = {
      x: center.x,
      y: center.y,
      dir: entranceWall.normal,
    };
  }

  for (const wall of walls) {
    if (wall.kind !== 'wall' || wall.roomIds.length !== 1) continue;

    const room = rooms.find((r) => r.id === wall.roomIds[0]);

    if (
      !room ||
      room.type === 'corridor' ||
      room.type === 'utility' ||
      room.type === 'pooja'
    ) {
      continue;
    }

    const length = dist(wall.a, wall.b);
    if (length < 1.15) continue;

    const blocked = openings.filter((o) => o.wallId === wall.id);
    if (blocked.some((o) => o.entrance)) continue;

    const bath = room.type === 'bathroom';
    const width = bath
      ? Math.min(0.7, length * 0.35)
      : Math.min(1.6, Math.max(0.9, length * 0.42));

    if (width < 0.5) continue;

    const sill = bath ? 1.35 : 0.9;
    const height = bath ? 0.6 : 1.2;

    if (sill + height > wall.height - 0.05) continue;

    openings.push({
      id: uid('win'),
      wallId: wall.id,
      kind: 'window',
      offset: Math.max(0.12, (length - width) / 2),
      width,
      height,
      sill,
      swing: 'left',
    });
  }

  return { walls, openings, entrance };
}

function doorOn(wall: Wall, width: number, entrance: boolean): Opening {
  const length = dist(wall.a, wall.b);
  const w = Math.min(width, Math.max(0.7, length - 0.16));

  return {
    id: uid(entrance ? 'entry' : 'door'),
    wallId: wall.id,
    kind: 'door',
    offset: Math.max(0.08, (length - w) / 2),
    width: w,
    height: 2.1,
    sill: 0,
    swing: 'left',
    entrance,
  };
}

function placeStairs(rooms: Room[], floors: number): Stair[] {
  const stairs: Stair[] = [];

  for (let level = 0; level < floors - 1; level++) {
    const host =
      rooms.find(
        (r) =>
          r.floor === level &&
          (r.type === 'living' || r.type === 'corridor'),
      ) ?? rooms.find((r) => r.floor === level);

    if (!host) continue;

    const b = bbox(host.polygon);
    const w = Math.min(1.15, Math.max(0.9, b.w * 0.22));
    const d = Math.min(2.8, Math.max(1.8, b.h * 0.34));

    stairs.push({
      id: uid('stair'),
      x: b.minX + 0.35,
      y: Math.min(b.maxY - d - 0.25, b.minY + 0.4),
      w,
      d,
      floor: level,
      steps: 16,
      direction: 'N',
    });
  }

  return stairs;
}

function upperCopy(rooms: Room[], floor: number): Room[] {
  let n = 2;

  return rooms
    .filter((r) => r.floor === 0 && r.type !== 'garage')
    .map((r) => {
      let type: RoomType = r.type;
      let name = r.name;
      let nameKn = r.nameKn;

      if (r.type === 'kitchen' || r.type === 'dining') {
        type = 'bedroom';
        name = `Bedroom ${n}`;
        nameKn = `ಮಲಗುವ ಕೋಣೆ ${n}`;
        n += 1;
      } else if (r.type === 'utility') {
        type = 'study';
        name = 'Study';
        nameKn = 'ಅಧ್ಯಯನ ಕೋಣೆ';
      } else if (r.type === 'living') {
        name = 'Family lounge';
        nameKn = 'ಕುಟುಂಬ ಲಾಂಜ್';
      }

      return {
        ...r,
        id: uid('room'),
        floor,
        type,
        name,
        nameKn,
        polygon: r.polygon.map((p) => ({ ...p })),
      };
    });
}

function terraceRoom(
  width: number,
  depth: number,
  floor: number,
  style: StyleName,
): Room {
  const preset = STYLE_PRESETS[style];
  const m = 0.15;

  return {
    id: uid('room'),
    name: 'Terrace',
    nameKn: 'ಮೆಟ್ಟಿಲು ಮಾಳಿಗೆ',
    type: 'balcony',
    polygon: rectPoly(
      m,
      m,
      Math.max(1, width - m * 2),
      Math.max(1, depth - m * 2),
    ),
    floor,
    materials: {
      wall: preset.wall,
      floor: 'vitrified',
      ceiling: preset.ceiling,
    },
  };
}

const FURNITURE_RULES: Partial<Record<RoomType, string[]>> = {
  living: ['sofa-3', 'coffee', 'tv-low', 'rug', 'plant-l', 'lamp-f'],
  bedroom: ['bed-queen', 'wardrobe-2', 'side-table', 'lamp-t', 'rug'],
  kitchen: ['counter', 'fridge'],
  bathroom: ['wc', 'basin'],
  dining: ['dine-6', 'chair-dine', 'chair-dine', 'chair-dine', 'chair-dine', 'pendant'],
  study: ['study-desk', 'chair-office', 'bookshelf'],
  pooja: ['pooja', 'lamp-t'],
  balcony: ['chair-out', 'plant-s'],
  utility: ['cabinet'],
  corridor: ['shoe', 'mirror'],
  garage: [],
};

function footprintInside(
  room: Room,
  x: number,
  z: number,
  w: number,
  d: number,
): boolean {
  const pts = [
    { x: x - w / 2, y: z - d / 2 },
    { x: x + w / 2, y: z - d / 2 },
    { x: x + w / 2, y: z + d / 2 },
    { x: x - w / 2, y: z + d / 2 },
  ];

  return pts.every((p) => pointInPoly(p, room.polygon));
}

export function furnishPlan(plan: PlanDocument): PlanDocument {
  const furniture: FurnitureInst[] = [];
  const lights: LightInst[] = [];

  for (const room of plan.rooms) {
    const b = bbox(room.polygon);
    const c = {
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    };

    const floor = plan.floors.find((f) => f.level === room.floor);
    const elevation = floor?.elevation ?? room.floor * FLOOR_H;

    lights.push({
      id: uid('light'),
      type: 'ceiling',
      floor: room.floor,
      roomId: room.id,
      position: {
        x: c.x,
        y: elevation + (floor?.height ?? FLOOR_H) - 0.12,
        z: c.y,
      },
      intensity: room.type === 'bathroom' ? 4 : 8,
      color: '#FFF4E0',
      temperature: 3500,
      enabled: false,
    });

    const skus = FURNITURE_RULES[room.type] ?? [];
    let chairSlot = 0;

    skus.forEach((sku, index) => {
      const item = catalogBySku(sku);
      if (!item) return;

      if (item.procedural === 'bed' && b.w < 2.2) {
        const smaller = catalogBySku('bed-single');
        if (smaller) return place(smaller);
      }

      place(item);

      function place(cat: NonNullable<ReturnType<typeof catalogBySku>>): void {
        const inset = 0.35;
        let x = c.x;
        let z = c.y;
        let rot = 0;

        if (cat.procedural === 'sofa' || cat.procedural === 'sectional') {
          z = b.maxY - cat.dimensions.d / 2 - inset;
          rot = Math.PI;
        } else if (cat.procedural === 'tv-unit') {
          z = b.minY + cat.dimensions.d / 2 + inset;
          rot = 0;
        } else if (cat.procedural === 'bed') {
          z = b.maxY - cat.dimensions.d / 2 - 0.2;
          rot = Math.PI;
        } else if (cat.procedural === 'wardrobe') {
          x = b.maxX - cat.dimensions.w / 2 - 0.15;
          z = c.y;
          rot = -Math.PI / 2;
        } else if (cat.procedural === 'chair' && room.type === 'dining') {
          const table = furniture.find(
            (f) => f.roomId === room.id && f.procedural === 'dining-table',
          );

          const spots = [
            [0.35, 0.15],
            [-0.35, 0.15],
            [0.35, -0.15],
            [-0.35, -0.15],
          ];

          const spot = spots[chairSlot % spots.length];
          chairSlot += 1;

          x = (table?.position.x ?? c.x) + spot[0];
          z = (table?.position.z ?? c.y) + spot[1];
          rot = spot[1] > 0 ? Math.PI : 0;
        } else if (cat.procedural === 'kitchen-counter') {
          x = b.maxX - Math.min(cat.dimensions.w, b.w - 0.4) / 2 - 0.1;
          z = b.maxY - cat.dimensions.d / 2 - 0.1;
          rot = Math.PI;
        } else if (cat.procedural === 'fridge') {
          x = b.minX + cat.dimensions.w / 2 + 0.15;
          z = b.maxY - cat.dimensions.d / 2 - 0.1;
        } else if (cat.procedural === 'desk') {
          x = b.minX + cat.dimensions.w / 2 + 0.2;
          z = b.maxY - cat.dimensions.d / 2 - 0.15;
          rot = Math.PI;
        } else if (index > 0) {
          x = b.minX + inset + cat.dimensions.w / 2 + (index % 3) * 0.4;
          z = b.minY + inset + cat.dimensions.d / 2;
        }

        x = Math.min(b.maxX - 0.2, Math.max(b.minX + 0.2, x));
        z = Math.min(b.maxY - 0.2, Math.max(b.minY + 0.2, z));

        if (b.w < cat.dimensions.w + 0.3 || b.h < cat.dimensions.d + 0.3) {
          if (
            cat.category !== 'lighting' &&
            cat.procedural !== 'rug' &&
            cat.procedural !== 'wc' &&
            cat.procedural !== 'basin'
          ) {
            return;
          }
        }

        if (
          !footprintInside(
            room,
            x,
            z,
            Math.min(cat.dimensions.w, b.w * 0.8),
            Math.min(cat.dimensions.d, b.h * 0.8),
          ) &&
          cat.procedural !== 'rug' &&
          cat.procedural !== 'lamp'
        ) {
          x = c.x;
          z = c.y;
        }

        furniture.push({
          id: uid('fur'),
          catalogId: cat.sku,
          name: cat.name,
          category: cat.category,
          procedural: cat.procedural,
          floor: room.floor,
          roomId: room.id,
          position: { x, y: elevation, z },
          rotation: rot,
          scale: { x: 1, y: 1, z: 1 },
          dimensions: { ...cat.dimensions },
          material: cat.materials[0] ?? 'wood',
          color: cat.color,
          price: cat.price,
          locked: false,
        });
      }
    });
  }

  return { ...plan, furniture, lights };
}

export function assemblePlan(
  rooms: Room[],
  input: GenerateInput,
  name: string,
): PlanDocument {
  const floors: FloorSpec[] = [];
  const floorCount = Math.max(1, Math.min(4, Math.round(input.floors)));

  for (let i = 0; i < floorCount; i++) {
    floors.push({
      level: i,
      name:
        i === 0
          ? 'Ground'
          : i === floorCount - 1 && input.terrace
            ? 'Terrace'
            : `Level ${i + 1}`,
      elevation: i * FLOOR_H,
      height: FLOOR_H,
    });
  }

  const { walls, openings, entrance } = deriveWalls(
    rooms,
    floors,
    input.facing,
  );

  const style = input.style ?? 'modern';

  const plan: PlanDocument = {
    id: uid('plan'),
    name,
    units: 'metric',
    floors,
    walls,
    openings,
    rooms,
    stairs: placeStairs(rooms, floors.length),
    columns: [],
    labels: [],
    dimensions: [],
    furniture: [],
    lights: [],
    bookmarks: [],
    plot: {
      width: input.plotWidth,
      depth: input.plotDepth,
    },
    style,
    facing: input.facing,
    vastu: input.vastu,
    roof: {
      type: input.terrace
        ? 'flat'
        : floorCount > 1
          ? 'flat'
          : 'gable',
      overhang: 0.6,
    },
    location: {
      lat: 12.9716,
      lng: 77.5946,
      address: 'Bengaluru, Karnataka',
      northAngle: 0,
    },
    budget: input.budget,
    grade: input.grade ?? 'standard',
    region: input.region ?? 'Bengaluru',
    entrance,
  };

  const width = Math.max(
    ...rooms.map((r) => bbox(r.polygon).maxX),
    input.plotWidth,
  );

  const depth = Math.max(
    ...rooms.map((r) => bbox(r.polygon).maxY),
    input.plotDepth,
  );

  plan.plot = { width, depth };

  return furnishPlan(plan);
}

export function generatePlan(input: GenerateInput): PlanDocument {
  const key = pickLayoutKey(input.bhk, input.vastu);
  const grid = LAYOUTS[key];
  const style = input.style ?? 'modern';

  let rooms = roomsFromCells(
    cellsFromGrid(grid),
    input.plotWidth,
    input.plotDepth,
    0,
    style,
  );

  const spun = rotateRooms(
    rooms,
    input.facing,
    input.plotWidth,
    input.plotDepth,
  );

  rooms = spun.rooms;

  const floorsWanted = Math.max(1, Math.min(3, Math.round(input.floors)));

  if (floorsWanted >= 2) {
    rooms = rooms.concat(upperCopy(rooms, 1));
  }

  if (input.terrace || floorsWanted >= 3) {
    rooms = rooms.concat([
      terraceRoom(
        spun.width,
        spun.depth,
        floorsWanted >= 2 ? 2 : 1,
        style,
      ),
    ]);
  }

  const normalizedCount = input.terrace
    ? floorsWanted >= 2
      ? 3
      : 2
    : floorsWanted;

  return assemblePlan(
    rooms,
    {
      ...input,
      floors: normalizedCount,
      plotWidth: spun.width,
      plotDepth: spun.depth,
    },
    input.name ?? 'Generated home',
  );
}

export function syncWalls(plan: PlanDocument): PlanDocument {
  const { walls, openings, entrance } = deriveWalls(
    plan.rooms,
    plan.floors,
    plan.facing,
  );

  return {
    ...plan,
    walls,
    openings,
    entrance,
    stairs: placeStairs(plan.rooms, plan.floors.length),
  };
}

export function rectsToPlan(
  rects: {
    type: RoomType;
    name?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    floor?: number;
  }[],
  input: GenerateInput,
): PlanDocument {
  const style = input.style ?? 'modern';
  const preset = STYLE_PRESETS[style];

  const rooms: Room[] = rects.map((r) => {
    const meta =
      Object.values(LETTER_NAME).find((n) => n.type === r.type) ??
      LETTER_NAME.L;

    return {
      id: uid('room'),
      name: r.name ?? meta.en,
      nameKn: meta.kn,
      type: r.type,
      polygon: ensureCCW(rectPoly(r.x, r.y, r.w, r.h)),
      floor: Math.max(0, (r.floor ?? 1) - 1),
      materials: {
        wall: preset.wall,
        floor: preset.floor,
        ceiling: preset.ceiling,
      },
    };
  });

  return assemblePlan(rooms, input, input.name ?? 'AI plan');
}

export interface PlanCheck {
  ok: boolean;
  issues: string[];
  overlaps: number;
  coverage: number;
  unreachable: string[];
}

export function validatePlan(plan: PlanDocument): PlanCheck {
  const issues: string[] = [];
  const roomIds = new Set<string>();

  // 1. Validate plot dimensions.
  const validPlot =
    Number.isFinite(plan.plot.width) &&
    Number.isFinite(plan.plot.depth) &&
    plan.plot.width > 0 &&
    plan.plot.depth > 0;

  if (!validPlot) {
    issues.push('Plot has invalid dimensions');
  }

  // 2. Check that at least one room exists.
  if (plan.rooms.length === 0) {
    issues.push('Plan has no rooms');
  }

  // 3. Validate room IDs, polygons, dimensions and plot boundaries.
  const validRooms: Room[] = [];

  for (const room of plan.rooms) {
    if (roomIds.has(room.id)) {
      issues.push(`Duplicate room ID: ${room.id}`);
    }

    roomIds.add(room.id);

    const poly = room.polygon;

    if (
      poly.length < 3 ||
      poly.some(
        (point) =>
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y),
      )
    ) {
      issues.push(`${room.name} has invalid geometry`);
      continue;
    }

    const area = polygonAreaSafe(poly);

    if (area < 1) {
      issues.push(`${room.name} is too small`);
    }

    const bounds = bbox(poly);

    if (bounds.w < 1.5 || bounds.h < 1.5) {
      issues.push(`${room.name} has insufficient dimensions`);
    }

    if (validPlot) {
      const outside = poly.some(
        (point) =>
          point.x < -0.01 ||
          point.y < -0.01 ||
          point.x > plan.plot.width + 0.01 ||
          point.y > plan.plot.depth + 0.01,
      );

      if (outside) {
        issues.push(`${room.name} extends outside the plot`);
      }
    }

    validRooms.push(room);
  }

  // 4. Check room overlaps on the same floor.
  const overlaps = polygonsOverlapCount(
    validRooms.map((room) => room.polygon),
    validRooms.map((room) => room.floor),
  );

  if (overlaps > 0) {
    issues.push(`${overlaps} room overlaps detected`);
  }

  // 5. Check ground-floor plot coverage.
  let coverage = 0;

  if (validPlot) {
    const ground = validRooms.filter(
      (room) => room.floor === 0,
    );

    coverage = coverageRatio(
      ground.map((room) => room.polygon),
      plan.plot.width,
      plan.plot.depth,
    );

    if (coverage < 0.9) {
      issues.push(
        `Plot coverage is only ${Math.round(coverage * 100)}%`,
      );
    }
  }

  // 6. Build room connectivity using actual door openings.
  const adjacency = new Map<string, Set<string>>();

  for (const room of validRooms) {
    adjacency.set(room.id, new Set());
  }

  for (const wall of plan.walls) {
    if (wall.roomIds.length < 2) continue;

    const hasDoor = plan.openings.some(
      (opening) =>
        opening.wallId === wall.id &&
        opening.kind === 'door',
    );

    if (!hasDoor) continue;

    for (let i = 0; i < wall.roomIds.length; i++) {
      for (let j = i + 1; j < wall.roomIds.length; j++) {
        const roomA = wall.roomIds[i];
        const roomB = wall.roomIds[j];

        adjacency.get(roomA)?.add(roomB);
        adjacency.get(roomB)?.add(roomA);
      }
    }
  }

  // 7. Check whether rooms are reachable through doorways.
  const unreachable: string[] = [];

  for (const floor of plan.floors) {
    const group = validRooms.filter(
      (room) => room.floor === floor.level,
    );

    if (group.length <= 1) continue;

    const start =
      group.find((room) => room.type === 'living') ??
      group[0];

    const visited = new Set<string>([start.id]);
    const queue: string[] = [start.id];

    while (queue.length > 0) {
      const current = queue.pop()!;

      for (const neighbor of adjacency.get(current) ?? []) {
        if (
          !visited.has(neighbor) &&
          group.some((room) => room.id === neighbor)
        ) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    for (const room of group) {
      if (!visited.has(room.id)) {
        unreachable.push(room.name);
      }
    }
  }

  if (unreachable.length > 0) {
    issues.push(
      `Rooms without a doorway connection: ${unreachable.join(', ')}`,
    );
  }

  return {
    ok: issues.length === 0,
    issues,
    overlaps,
    coverage,
    unreachable,
  };
}

function polygonAreaSafe(poly: Vec2[]): number {
  if (poly.length < 3) return 0;

  let area = 0;

  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;

    area +=
      poly[i].x * poly[j].y -
      poly[j].x * poly[i].y;
  }

  return Math.abs(area) / 2;
}

export function templateInputs(): {
  id: string;
  name: string;
  nameKn: string;
  input: GenerateInput;
}[] {
  const base = {
    facing: 'S' as Facing,
    vastu: false,
    budget: 7500000,
    style: 'modern' as StyleName,
    grade: 'standard' as const,
    region: 'Bengaluru',
  };

  return [
    {
      id: 'studio',
      name: 'Studio',
      nameKn: 'ಸ್ಟುಡಿಯೋ',
      input: {
        ...base,
        name: 'Studio',
        plotWidth: 6.5,
        plotDepth: 8,
        floors: 1,
        bhk: 0,
        budget: 3500000,
      },
    },
    {
      id: '1bhk',
      name: '1 BHK',
      nameKn: '೧ ಬಿಎಚ್‌ಕೆ',
      input: {
        ...base,
        name: '1 BHK',
        plotWidth: 8,
        plotDepth: 10,
        floors: 1,
        bhk: 1,
        budget: 5000000,
      },
    },
    {
      id: '2bhk',
      name: '2 BHK',
      nameKn: '೨ ಬಿಎಚ್‌ಕೆ',
      input: {
        ...base,
        name: '2 BHK',
        plotWidth: 10,
        plotDepth: 12,
        floors: 1,
        bhk: 2,
        budget: 8000000,
      },
    },
    {
      id: '3bhk',
      name: '3 BHK',
      nameKn: '೩ ಬಿಎಚ್‌ಕೆ',
      input: {
        ...base,
        name: '3 BHK',
        plotWidth: 12,
        plotDepth: 14,
        floors: 1,
        bhk: 3,
        budget: 12000000,
      },
    },
    {
      id: 'duplex',
      name: 'Duplex villa',
      nameKn: 'ಡ್ಯುಪ್ಲೆಕ್ಸ್ ವಿಲ್ಲಾ',
      input: {
        ...base,
        name: 'Duplex villa',
        plotWidth: 12,
        plotDepth: 14,
        floors: 2,
        bhk: 3,
        terrace: true,
        budget: 18000000,
        grade: 'premium',
        style: 'luxury',
      },
    },
    {
      id: 'vastu',
      name: 'Vastu home',
      nameKn: 'ವಾಸ್ತು ಮನೆ',
      input: {
        ...base,
        name: 'Vastu home',
        plotWidth: 12,
        plotDepth: 15,
        floors: 1,
        bhk: 3,
        facing: 'E',
        vastu: true,
        budget: 14000000,
        style: 'traditional',
      },
    },
    {
      id: '30x40',
      name: '30×40 site',
      nameKn: '೩೦×೪೦ ನಿವೇಶನ',
      input: {
        ...base,
        name: '30×40 site',
        plotWidth: 9.144,
        plotDepth: 12.192,
        floors: 1,
        bhk: 2,
        facing: 'E',
        budget: 7000000,
      },
    },
    {
      id: '40x60',
      name: '40×60 site',
      nameKn: '೪೦×೬೦ ನಿವೇಶನ',
      input: {
        ...base,
        name: '40×60 site',
        plotWidth: 12.192,
        plotDepth: 18.288,
        floors: 2,
        bhk: 4,
        terrace: true,
        budget: 22000000,
        grade: 'premium',
      },
    },
  ];
}

export function buildTemplate(id: string): PlanDocument {
  const t = templateInputs().find((x) => x.id === id) ?? templateInputs()[2];
  const plan = generatePlan(t.input);
  plan.name = t.name;
  return plan;
}

export function listTemplates(): PlanDocument[] {
  return templateInputs().map((t) => {
    const plan = generatePlan(t.input);
    plan.name = t.name;
    return plan;
  });
}
