import { findRate } from './rates';
import type { CostReport, PlanDocument } from './types';
import { polygonArea } from './geometry';

const SPLIT: { key: string; label: string; labelKn: string; ratio: number }[] = [
  { key: 'structure', label: 'Structure', labelKn: 'ರಚನೆ', ratio: 0.4 },
  { key: 'masonry', label: 'Masonry', labelKn: 'ಕಲ್ಲುಗೆಲಸ', ratio: 0.15 },
  { key: 'flooring', label: 'Flooring', labelKn: 'ನೆಲಹಾಸು', ratio: 0.1 },
  { key: 'plumbing', label: 'Plumbing', labelKn: 'ಕೊಳಾಯಿ', ratio: 0.08 },
  { key: 'electrical', label: 'Electrical', labelKn: 'ವಿದ್ಯುತ್', ratio: 0.08 },
  { key: 'painting', label: 'Painting', labelKn: 'ಬಣ್ಣ', ratio: 0.05 },
  { key: 'openings', label: 'Doors & windows', labelKn: 'ಬಾಗಿಲು ಮತ್ತು ಕಿಟಕಿ', ratio: 0.07 },
  { key: 'finishing', label: 'Finishing', labelKn: 'ಅಂತಿಮ ಮುಕ್ತಾಯ', ratio: 0.07 },
];

export function builtUpArea(plan: PlanDocument): number {
  return plan.rooms.filter((r) => r.type !== 'balcony').reduce((s, r) => s + polygonArea(r.polygon), 0);
}

export function wallSurfaceArea(plan: PlanDocument): { interior: number; exterior: number } {
  let interior = 0;
  let exterior = 0;
  for (const wall of plan.walls) {
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
    let area = length * wall.height;
    for (const o of plan.openings.filter((op) => op.wallId === wall.id)) area -= o.width * o.height;
    area = Math.max(0, area);
    if (wall.roomIds.length >= 2) interior += area * 2;
    else exterior += area;
  }
  return { interior, exterior };
}

export function estimateCost(plan: PlanDocument): CostReport {
  const sqm = builtUpArea(plan);
  const sqft = sqm * 10.76391041671;
  const rate = findRate(plan.region, plan.grade);
  const base = sqft * rate.ratePerSqft;
  const lines = SPLIT.map((p) => ({
    key: p.key,
    label: p.label,
    labelKn: p.labelKn,
    amount: base * p.ratio,
  }));
  const interior = plan.furniture.reduce((s, f) => s + f.price, 0);
  lines.push({ key: 'interior', label: 'Furniture & interiors', labelKn: 'ಪೀಠೋಪಕರಣ', amount: interior });
  const contingency = base * 0.05;
  const gst = (base + contingency + interior) * 0.18;
  lines.push({ key: 'contingency', label: 'Contingency 5%', labelKn: 'ಆಕಸ್ಮಿಕ ೫%', amount: contingency });
  lines.push({ key: 'gst', label: 'GST 18%', labelKn: 'ಜಿಎಸ್‌ಟಿ ೧೮%', amount: gst });
  const surfaces = wallSurfaceArea(plan);
  const paintArea = surfaces.interior + surfaces.exterior;
  const paintLitres = (paintArea * 2) / 10;
  const tileCount = Math.ceil((sqm / (0.6 * 0.6)) * 1.1);
  const total = base + interior + contingency + gst;
  const saveTips: string[] = [];
  if (plan.grade !== 'basic') saveTips.push('Switching one grade down reduces the shell rate before finishes are chosen.');
  if (interior > base * 0.25) saveTips.push('Interior furniture is a large share — swap luxury sofas and marble tables for the standard catalog.');
  if (paintLitres > 40) saveTips.push('A single light paint colour across bedrooms cuts wastage and labour.');
  const solar = estimateSolar(plan);
  saveTips.push(`Roof can host about ${solar.panels} panels (~${solar.dailyKwh.toFixed(1)} kWh/day in Bengaluru sun).`);
  return {
    builtUpSqm: sqm,
    builtUpSqft: sqft,
    ratePerSqft: rate.ratePerSqft,
    construction: base,
    interior,
    contingency,
    gst,
    total,
    lines,
    paintLitres,
    tileCount,
    overBudget: plan.budget > 0 && total > plan.budget,
    budget: plan.budget,
    saveTips,
  };
}

export function estimateSolar(plan: PlanDocument): { roofSqm: number; dailyKwh: number; yearlyKwh: number; panels: number } {
  const roofSqm = plan.plot.width * plan.plot.depth * 0.62;
  const irradiance = plan.location.lat < 15 ? 5.5 : 5.0;
  const dailyKwh = roofSqm * irradiance * 0.18 * 0.75;
  return { roofSqm, dailyKwh, yearlyKwh: dailyKwh * 365, panels: Math.max(1, Math.floor(roofSqm / 2)) };
}

export function estimateRainwater(plan: PlanDocument): { litres: number; roofSqm: number } {
  const roofSqm = plan.plot.width * plan.plot.depth;
  const rainfallM = 0.97;
  return { roofSqm, litres: roofSqm * rainfallM * 0.8 * 1000 };
}
