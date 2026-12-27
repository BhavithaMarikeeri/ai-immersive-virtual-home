import { catalogBySku } from './catalog';
import { bbox, ensureCCW, polygonArea, rectPoly } from './geometry';
import { uid } from './ids';
import { assemblePlan } from './planBuild';
import { STYLE_PRESETS } from './styles';
import type { EditorCommand, Facing, GenerateInput, Grade, PlanDocument, RoomType, StyleName, Vec2 } from './types';

const ROOM_WORDS: { re: RegExp; type: RoomType }[] = [
  { re: /living|hall|ವಾಸ/, type: 'living' },
  { re: /bed|ಮಲಗು/, type: 'bedroom' },
  { re: /kitchen|ಅಡುಗೆ/, type: 'kitchen' },
  { re: /bath|toilet|ಸ್ನಾನ/, type: 'bathroom' },
  { re: /dining|ಊಟ/, type: 'dining' },
  { re: /study|ಅಧ್ಯಯನ/, type: 'study' },
  { re: /pooja|ಪೂಜ/, type: 'pooja' },
  { re: /balcony|ಬಾಲ್ಕನಿ/, type: 'balcony' },
];

const COLORS: Record<string, string> = {
  'sage green': '#B7C4B2',
  sage: '#B7C4B2',
  white: '#F7F4EE',
  ivory: '#F4EFE4',
  green: '#C9D7C5',
  ಹಸಿರು: '#C9D7C5',
  blue: '#C5D5E4',
  ನೀಲಿ: '#C5D5E4',
  grey: '#C8C6C2',
  gray: '#C8C6C2',
  terracotta: '#D08A6A',
  navy: '#1C2838',
  blush: '#E7C9C4',
  cream: '#F3E6D0',
};

function roomFromText(text: string): RoomType | undefined {
  return ROOM_WORDS.find((w) => w.re.test(text))?.type;
}

export function parseCommand(text: string): EditorCommand | null {
  const s = text.trim().toLowerCase();
  const bigger = s.match(/(?:make|resize).*?(bigger|larger|smaller|ದೊಡ್ಡ|ಚಿಕ್ಕ)/);
  if (bigger || /ದೊಡ್ಡದು|ಚಿಕ್ಕದು/.test(s)) {
    const shrink = /smaller|ಚಿಕ್ಕ/.test(s);
    return { type: 'resize-room', roomType: roomFromText(s) ?? 'living', deltaM: shrink ? -0.4 : 0.45 };
  }
  if (/widen .*door|doors wider|ಬಾಗಿಲು/.test(s)) return { type: 'widen-doors', minWidth: 0.9 };
  const paint = s.match(/paint .*?(sage green|sage|ivory|white|green|blue|grey|gray|terracotta|navy|blush|cream|ಹಸಿರು|ನೀಲಿ)/);
  if (paint || /ಬಣ್ಣ/.test(s)) {
    const key = paint?.[1] ?? (s.includes('ಹಸಿರು') ? 'ಹಸಿರು' : 'sage');
    return { type: 'paint-room', roomType: roomFromText(s) ?? 'bedroom', color: COLORS[key] ?? '#B7C4B2' };
  }
  if (/sectional/.test(s) && /sofa/.test(s)) return { type: 'swap-furniture', from: 'sofa', to: 'sofa-sec' };
  if (/queen/.test(s) && /bed/.test(s)) return { type: 'swap-furniture', from: 'bed', to: 'bed-queen' };
  const style = s.match(/\b(modern|minimalist|industrial|traditional|scandinavian|luxury)\b/);
  if (style && /style|apply|preset|ಶೈಲಿ/.test(s)) return { type: 'set-style', style: style[1] as StyleName };
  if (/add .*plant|ಗಿಡ/.test(s)) return { type: 'add-furniture', kind: 'plant-s', roomType: roomFromText(s) ?? 'living' };
  if (/add .*window|ಕಿಟಕಿ/.test(s)) return { type: 'add-window', roomType: roomFromText(s) ?? 'living' };
  return null;
}

function replaceRoomPoly(plan: PlanDocument, roomId: string, poly: Vec2[]): PlanDocument {
  return {
    ...plan,
    rooms: plan.rooms.map((r) => (r.id === roomId ? { ...r, polygon: ensureCCW(poly) } : r)),
  };
}

export function applyCommand(plan: PlanDocument, cmd: EditorCommand): PlanDocument {
  if (cmd.type === 'paint-room' && cmd.color) {
    return {
      ...plan,
      rooms: plan.rooms.map((r) =>
        !cmd.roomType || r.type === cmd.roomType ? { ...r, materials: { ...r.materials, wall: cmd.color as string } } : r,
      ),
    };
  }
  if (cmd.type === 'set-floor' && cmd.floorMaterial) {
    return {
      ...plan,
      rooms: plan.rooms.map((r) =>
        !cmd.roomType || r.type === cmd.roomType ? { ...r, materials: { ...r.materials, floor: cmd.floorMaterial as string } } : r,
      ),
    };
  }
  if (cmd.type === 'set-style' && cmd.style) {
    const preset = STYLE_PRESETS[cmd.style];
    return {
      ...plan,
      style: cmd.style,
      rooms: plan.rooms.map((r) => ({
        ...r,
        materials: {
          wall: preset.wall,
          floor: r.type === 'bathroom' ? 'tile-blue' : preset.floor,
          ceiling: preset.ceiling,
        },
      })),
    };
  }
  if (cmd.type === 'widen-doors') {
    const min = cmd.minWidth ?? 0.9;
    return {
      ...plan,
      openings: plan.openings.map((o) => {
        if (o.kind !== 'door') return o;
        const wall = plan.walls.find((w) => w.id === o.wallId);
        const length = wall ? Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y) : 2;
        const width = Math.min(Math.max(o.width, min), Math.max(0.7, length - 0.12));
        return { ...o, width, offset: Math.max(0.06, (length - width) / 2) };
      }),
    };
  }
  if (cmd.type === 'swap-furniture' && cmd.to) {
    const item = catalogBySku(cmd.to);
    if (!item) return plan;
    let swapped = false;
    return {
      ...plan,
      furniture: plan.furniture.map((f) => {
        if (swapped) return f;
        if (cmd.from && !f.procedural.includes(cmd.from) && !f.catalogId.includes(cmd.from)) return f;
        swapped = true;
        return {
          ...f,
          catalogId: item.sku,
          name: item.name,
          procedural: item.procedural,
          dimensions: { ...item.dimensions },
          price: item.price,
          color: item.color,
          material: item.materials[0] ?? f.material,
        };
      }),
    };
  }
  if (cmd.type === 'add-furniture' && cmd.kind) {
    const item = catalogBySku(cmd.kind);
    const room = plan.rooms.find((r) => r.type === (cmd.roomType ?? 'living') && r.floor === 0) ?? plan.rooms[0];
    if (!item || !room) return plan;
    const c = bbox(room.polygon);
    const floor = plan.floors.find((f) => f.level === room.floor);
    return {
      ...plan,
      furniture: [
        ...plan.furniture,
        {
          id: uid('fur'),
          catalogId: item.sku,
          name: item.name,
          category: item.category,
          procedural: item.procedural,
          floor: room.floor,
          roomId: room.id,
          position: { x: (c.minX + c.maxX) / 2, y: floor?.elevation ?? 0, z: (c.minY + c.maxY) / 2 },
          rotation: 0,
          scale: { x: 1, y: 1, z: 1 },
          dimensions: { ...item.dimensions },
          material: item.materials[0] ?? 'wood',
          color: item.color,
          price: item.price,
          locked: false,
        },
      ],
    };
  }
  if (cmd.type === 'resize-room' && cmd.roomType) {
    const room = plan.rooms.find((r) => r.type === cmd.roomType && r.floor === 0);
    if (!room) return plan;
    const b = bbox(room.polygon);
    const delta = cmd.deltaM ?? 0.4;
    const poly = rectPoly(b.minX - delta / 2, b.minY - delta / 2, Math.max(1.2, b.w + delta), Math.max(1.2, b.h + delta));
    const next = replaceRoomPoly(plan, room.id, poly);
    return rebuildKeepingFurniture(next);
  }
  if (cmd.type === 'add-window' && cmd.roomType) {
    const room = plan.rooms.find((r) => r.type === cmd.roomType);
    if (!room) return plan;
    const wall = plan.walls.find((w) => w.roomIds.length === 1 && w.roomIds[0] === room.id && w.kind === 'wall' && !plan.openings.some((o) => o.wallId === w.id && o.kind === 'window'));
    if (!wall) return plan;
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
    const width = Math.min(1.4, length * 0.45);
    return {
      ...plan,
      openings: [
        ...plan.openings,
        { id: uid('win'), wallId: wall.id, kind: 'window', offset: (length - width) / 2, width, height: 1.2, sill: 0.9, swing: 'left' },
      ],
    };
  }
  if (cmd.type === 'add-room') {
    const poly = rectPoly(0.4, 0.4, 3, 3);
    void polygonArea(poly);
    return plan;
  }
  return plan;
}

function rebuildKeepingFurniture(plan: PlanDocument): PlanDocument {
  const furniture = plan.furniture;
  const lights = plan.lights;
  const bookmarks = plan.bookmarks;
  const rebuilt = assemblePlan(
    plan.rooms,
    {
      plotWidth: plan.plot.width,
      plotDepth: plan.plot.depth,
      floors: plan.floors.length,
      bhk: plan.rooms.filter((r) => r.type === 'bedroom' && r.floor === 0).length,
      facing: plan.facing,
      vastu: plan.vastu,
      budget: plan.budget,
      terrace: plan.floors.some((f) => f.name === 'Terrace'),
      style: plan.style,
      grade: plan.grade,
      region: plan.region,
      name: plan.name,
    },
    plan.name,
  );
  return {
    ...rebuilt,
    id: plan.id,
    furniture,
    lights,
    bookmarks,
    labels: plan.labels,
    dimensions: plan.dimensions,
    location: plan.location,
    units: plan.units,
    roof: plan.roof,
  };
}

export function commandReply(cmd: EditorCommand | null, lang: 'en' | 'kn'): string {
  if (!cmd) {
    return lang === 'kn'
      ? 'ನಾನು ಯೋಜನೆಯನ್ನು ನೋಡಿದ್ದೇನೆ. “ವಾಸದ ಕೋಣೆ ದೊಡ್ಡದು ಮಾಡು” ಅಥವಾ “paint the bedroom sage” ಎಂದು ಹೇಳಿ.'
      : 'I can see this plan. Try “make the living room bigger”, “paint the bedroom sage”, or “swap the sofa for a sectional”.';
  }
  return lang === 'kn' ? 'ಬದಲಾವಣೆಯನ್ನು ಯೋಜನೆಗೆ ಅನ್ವಯಿಸಿದ್ದೇನೆ.' : 'Applied that change to the current plan.';
}

/**
 * Parses a natural-language house design request (metric or feet) into validated
 * GenerateInput parameters plus a readable architectural summary.
 */
export function parseHousePrompt(prompt: string): { input: GenerateInput; explanation: string } {
  const s = prompt.toLowerCase();

  // Plot size detection: e.g. "40 x 60 ft", "12x15m", "30 by 40 feet"
  let plotWidth = 10;
  let plotDepth = 12;
  const dimMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(ft|feet|foot|'|m|meter|meters|metre)?/);
  if (dimMatch) {
    const a = Number(dimMatch[1]);
    const b = Number(dimMatch[2]);
    const unit = dimMatch[3] ?? (a >= 20 || b >= 20 ? 'ft' : 'm');
    const factor = /ft|feet|foot|'/.test(unit) ? 0.3048 : 1;
    plotWidth = Math.max(4, Math.min(80, Number((a * factor).toFixed(2))));
    plotDepth = Math.max(4, Math.min(80, Number((b * factor).toFixed(2))));
  }

  let bhk = 2;
  if (/\bstudio\b/.test(s)) bhk = 0;
  else {
    const bhkMatch = s.match(/(\d)\s*(?:bhk|bed|bedroom)/);
    if (bhkMatch) bhk = Math.max(1, Math.min(6, Number(bhkMatch[1])));
  }

  let floors = 1;
  if (/\bduplex\b|\b2\s*(?:floor|storey|story)\b|\btwo[\s-]*(?:floor|storey|story)\b|\bg\s*\+\s*1\b/.test(s)) floors = 2;
  else if (/\btriplex\b|\b3\s*(?:floor|storey|story)\b|\bthree[\s-]*(?:floor|storey|story)\b|\bg\s*\+\s*2\b/.test(s)) floors = 3;
  else {
    const fMatch = s.match(/(\d+)\s*(?:floor|storey|story)/);
    if (fMatch) floors = Math.max(1, Math.min(10, Number(fMatch[1])));
  }

  let facing: Facing = 'E';
  if (/north[\s-]*facing|\bnorth\b/.test(s)) facing = 'N';
  else if (/south[\s-]*facing|\bsouth\b/.test(s)) facing = 'S';
  else if (/west[\s-]*facing|\bwest\b/.test(s)) facing = 'W';
  else if (/east[\s-]*facing|\beast\b/.test(s)) facing = 'E';

  let style: StyleName = 'modern';
  if (/mediterranean/.test(s)) style = 'mediterranean';
  else if (/scandinavian|nordic/.test(s)) style = 'scandinavian';
  else if (/contemporary/.test(s)) style = 'contemporary';
  else if (/minimalist|minimal/.test(s)) style = 'minimalist';
  else if (/traditional|indian|heritage/.test(s)) style = 'traditional';
  else if (/industrial|loft/.test(s)) style = 'industrial';
  else if (/luxury|villa|premium/.test(s)) style = 'luxury';

  let grade: Grade = 'standard';
  if (/budget|economy|basic|affordable/.test(s)) grade = 'basic';
  else if (/luxury|ultra/.test(s)) grade = 'luxury';
  else if (/premium|spacious|high[\s-]*end/.test(s)) grade = 'premium';

  const vastu = /vastu|vaastu/.test(s);
  const terrace = /terrace|rooftop|balcony/.test(s);

  const areaSqft = Math.round(plotWidth * plotDepth * 10.7639 * floors);
  const estBudget = Math.round(areaSqft * (grade === 'luxury' ? 5200 : grade === 'premium' ? 3800 : grade === 'basic' ? 1900 : 2600));

  const input: GenerateInput = {
    name: `${style.charAt(0).toUpperCase() + style.slice(1)} ${bhk === 0 ? 'Studio' : `${bhk} BHK`}`,
    plotWidth,
    plotDepth,
    floors,
    bhk,
    facing,
    vastu,
    terrace,
    style,
    grade,
    region: 'Bengaluru',
    budget: estBudget,
  };

  const explanation = `Designed a ${style} ${bhk === 0 ? 'studio' : `${bhk} BHK`} across ${floors} floor(s) on a ${plotWidth.toFixed(1)}m × ${plotDepth.toFixed(1)}m (${Math.round(plotWidth * 3.28084)} × ${Math.round(plotDepth * 3.28084)} ft) ${facing}-facing plot${vastu ? ' with optional Vastu zone alignment' : ''}${terrace ? ' and terrace/balcony access' : ''}.`;

  return { input, explanation };
}
