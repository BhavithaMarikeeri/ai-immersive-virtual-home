import type { CostReport, PlanDocument } from './types';

export function planToSvg(plan: PlanDocument, floor = 0): string {
  const pad = 20;
  const scale = 36;
  const w = plan.plot.width * scale + pad * 2;
  const h = plan.plot.depth * scale + pad * 2;
  const X = (x: number) => pad + x * scale;
  const Y = (y: number) => pad + (plan.plot.depth - y) * scale;
  const rooms = plan.rooms
    .filter((r) => r.floor === floor)
    .map((r) => {
      const pts = r.polygon.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ');
      return `<polygon points="${pts}" fill="${r.materials.wall}" fill-opacity="0.35" stroke="#1c2838" stroke-width="1"/>`;
    })
    .join('');
  const walls = plan.walls
    .filter((wl) => wl.floor === floor)
    .map((wl) => `<line x1="${X(wl.a.x)}" y1="${Y(wl.a.y)}" x2="${X(wl.b.x)}" y2="${Y(wl.b.y)}" stroke="#142033" stroke-width="${wl.thickness * scale}"/>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${rooms}${walls}</svg>`;
}

export function planToDxf(plan: PlanDocument, floor = 0): string {
  const lines = ['0', 'SECTION', '2', 'ENTITIES'];
  for (const wall of plan.walls.filter((w) => w.floor === floor)) {
    lines.push('0', 'LINE', '8', wall.kind === 'railing' ? 'RAILING' : 'WALLS', '10', String(wall.a.x), '20', String(wall.a.y), '11', String(wall.b.x), '21', String(wall.b.y));
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

export function bomToCsv(plan: PlanDocument, cost: CostReport): string {
  const header = 'kind,name,qty,unit,amount_inr';
  const rows = [
    header,
    ...plan.furniture.map((f) => `furniture,"${f.name.replace(/"/g, '')}",1,item,${f.price}`),
    ...cost.lines.map((l) => `cost,"${l.label}",1,lump,${Math.round(l.amount)}`),
    `meta,paint litres,${cost.paintLitres.toFixed(1)},L,0`,
    `meta,tiles,${cost.tileCount},nos,0`,
  ];
  return rows.join('\n');
}
