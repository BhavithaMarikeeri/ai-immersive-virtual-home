import type { Vec2 } from './types';

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function mul(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function len(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function norm(a: Vec2): Vec2 {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
}

export function signedArea(poly: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    s += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return s / 2;
}

export function polygonArea(poly: Vec2[]): number {
  return Math.abs(signedArea(poly));
}

export function centroid(poly: Vec2[]): Vec2 {
  if (!poly.length) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

export function bbox(poly: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function rectPoly(x: number, y: number, w: number, h: number): Vec2[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

export function pointInPoly(p: Vec2, poly: Vec2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    const intersect =
      (pi.y > p.y) !== (pj.y > p.y) &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y || 1e-9) + pi.x;
    if (intersect) c = !c;
  }
  return c;
}

export function aabbOverlap(a: Vec2[], b: Vec2[], eps = 0.04): boolean {
  const A = bbox(a);
  const B = bbox(b);
  const iw = Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX);
  const ih = Math.min(A.maxY, B.maxY) - Math.max(A.minY, B.minY);
  return iw > eps && ih > eps;
}

export function snap(v: number, grid = 0.25): number {
  return Math.round(v / grid) * grid;
}

export function snapPoint(p: Vec2, grid = 0.25): Vec2 {
  return { x: snap(p.x, grid), y: snap(p.y, grid) };
}

export function orthogonal(a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: b.x, y: a.y };
  return { x: a.x, y: b.y };
}

export function snapAngle(a: Vec2, b: Vec2, step = Math.PI / 4): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ang = Math.atan2(dy, dx);
  const s = Math.round(ang / step) * step;
  const L = Math.hypot(dx, dy);
  return { x: a.x + Math.cos(s) * L, y: a.y + Math.sin(s) * L };
}

export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; d: number } {
  const ab = sub(b, a);
  const L2 = dot(ab, ab) || 1e-9;
  let t = dot(sub(p, a), ab) / L2;
  t = Math.max(0, Math.min(1, t));
  const point = add(a, mul(ab, t));
  return { point, t, d: dist(p, point) };
}

export function rotateAround(p: Vec2, c: Vec2, rad: number): Vec2 {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

export function ensureCCW(poly: Vec2[]): Vec2[] {
  return signedArea(poly) < 0 ? [...poly].reverse() : poly;
}

export function outwardNormal(a: Vec2, b: Vec2): Vec2 {
  const d = sub(b, a);
  return norm({ x: d.y, y: -d.x });
}

export function wallYaw(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.y - a.y;
  return Math.atan2(-dz, dx);
}

export function coverageRatio(polys: Vec2[][], width: number, depth: number, step = 0.35): number {
  let hit = 0;
  let total = 0;
  for (let x = step / 2; x < width; x += step) {
    for (let y = step / 2; y < depth; y += step) {
      total += 1;
      if (polys.some((poly) => pointInPoly({ x, y }, poly))) hit += 1;
    }
  }
  return total ? hit / total : 0;
}
function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) -
    (b.y - a.y) * (c.x - a.x);
}

function properSegmentsIntersect(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2,
): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  return (
    ((o1 > 1e-8 && o2 < -1e-8) || (o1 < -1e-8 && o2 > 1e-8)) &&
    ((o3 > 1e-8 && o4 < -1e-8) || (o3 < -1e-8 && o4 > 1e-8))
  );
}

function polygonsOverlap(a: Vec2[], b: Vec2[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  if (!aabbOverlap(a, b)) return false;

  // Check whether any edges cross through each other.
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];

    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];

      if (properSegmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  // Check whether one polygon is inside the other.
  return a.some((p) => pointInPoly(p, b)) ||
    b.some((p) => pointInPoly(p, a));
}

export function polygonsOverlapCount(polys: Vec2[][], floorIds: number[]): number {
  let n = 0;

  for (let i = 0; i < polys.length; i++) {
    for (let j = i + 1; j < polys.length; j++) {
      if (floorIds[i] !== floorIds[j]) continue;

      if (polygonsOverlap(polys[i], polys[j])) {
        n += 1;
      }
    }
  }

  return n;
}
