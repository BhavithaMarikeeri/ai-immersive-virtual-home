import SunCalc from 'suncalc';
import type { PlanDocument, SunReport, SunSample } from './types';

export function sunVector(azimuth: number, altitude: number): { x: number; y: number; z: number } {
  const cosAlt = Math.cos(altitude);
  return {
    x: -Math.sin(azimuth) * cosAlt,
    y: Math.sin(altitude),
    z: -Math.cos(azimuth) * cosAlt,
  };
}

function atHour(day: Date, hour: number): Date {
  const d = new Date(day);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export function sunSamples(plan: PlanDocument, day: Date): SunSample[] {
  const out: SunSample[] = [];
  for (let hour = 5; hour <= 19; hour++) {
    const pos = SunCalc.getPosition(atHour(day, hour), plan.location.lat, plan.location.lng);
    out.push({ hour, altitude: pos.altitude, azimuth: pos.azimuth });
  }
  return out;
}

function roomHours(plan: PlanDocument, day: Date): Map<string, number> {
  const hours = new Map<string, number>();
  for (const room of plan.rooms) hours.set(room.id, 0);
  for (let hour = 6; hour <= 18; hour++) {
    const pos = SunCalc.getPosition(atHour(day, hour), plan.location.lat, plan.location.lng);
    if (pos.altitude <= 0.02) continue;
    const sun = sunVector(pos.azimuth, pos.altitude);
    const lit = new Set<string>();
    for (const opening of plan.openings) {
      if (opening.kind !== 'window') continue;
      const wall = plan.walls.find((w) => w.id === opening.wallId);
      if (!wall || wall.roomIds.length !== 1) continue;
      const nx = wall.normal.x;
      const nz = wall.normal.y;
      const facingSun = nx * sun.x + nz * sun.z;
      if (facingSun > 0.12) lit.add(wall.roomIds[0]);
    }
    for (const id of lit) hours.set(id, (hours.get(id) ?? 0) + 1);
  }
  return hours;
}

function scoreFrom(hours: Map<string, number>, plan: PlanDocument): number {
  const useful = plan.rooms.filter((r) => r.type !== 'bathroom' && r.type !== 'corridor' && r.type !== 'utility');
  if (!useful.length) return 0;
  const avg = useful.reduce((s, r) => s + (hours.get(r.id) ?? 0), 0) / useful.length;
  return Math.max(0, Math.min(100, Math.round((avg / 7) * 100)));
}

export function analyseSun(plan: PlanDocument, day = new Date()): SunReport {
  const summer = new Date(day.getFullYear(), 5, 21, 12, 0, 0);
  const winter = new Date(day.getFullYear(), 11, 21, 12, 0, 0);
  const today = roomHours(plan, day);
  const summerHours = roomHours(plan, summer);
  const winterHours = roomHours(plan, winter);
  const rooms = plan.rooms
    .filter((r) => r.floor === 0)
    .map((r) => {
      const h = today.get(r.id) ?? 0;
      return { roomId: r.id, name: r.name, hours: h, score: Math.round((h / 8) * 100) };
    });
  const score = scoreFrom(today, plan);
  const tips = [
    score < 55 ? 'Add shading to west windows and keep south openings generous for Bengaluru.' : 'Daylight is healthy. Use light sheers on the brightest facade.',
    'Cross-ventilate bedrooms by keeping windows on two different walls where the plan allows.',
  ];
  return {
    date: day.toISOString().slice(0, 10),
    rooms,
    score,
    summerScore: scoreFrom(summerHours, plan),
    winterScore: scoreFrom(winterHours, plan),
    path: sunSamples(plan, day),
    summerPath: sunSamples(plan, summer),
    winterPath: sunSamples(plan, winter),
    tips,
  };
}
