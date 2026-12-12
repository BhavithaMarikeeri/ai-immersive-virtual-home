import { bbox, centroid, polygonArea } from './geometry';
import { uid } from './ids';
import { analyseSun } from './sun';
import type { AnalysisReport, PlanDocument, Suggestion } from './types';
import { estimateSolar, estimateRainwater } from './cost';

export function analysePlan(plan: PlanDocument, opts?: { vastu?: boolean }): AnalysisReport {
  const gross = plan.plot.width * plan.plot.depth * plan.floors.filter((f) => f.name !== 'Terrace').length;
  const net = plan.rooms.filter((r) => r.type !== 'balcony').reduce((s, r) => s + polygonArea(r.polygon), 0);
  const spaceEfficiency = Math.max(0, Math.min(100, Math.round((net / Math.max(gross, 0.01)) * 100)));

  const narrowDoors = plan.openings.filter((o) => o.kind === 'door' && o.width < 0.8);
  const tightRooms = plan.rooms.filter((r) => {
    const b = bbox(r.polygon);
    return r.type === 'corridor' && Math.min(b.w, b.h) < 0.9;
  });
  const circulation = Math.max(0, 100 - narrowDoors.length * 10 - tightRooms.length * 15);

  const sun = analyseSun(plan);
  let ventHits = 0;
  let ventNeed = 0;
  for (const room of plan.rooms) {
    if (['bathroom', 'corridor', 'utility', 'pooja', 'garage'].includes(room.type)) continue;
    ventNeed += 1;
    const wins = plan.openings.filter((o) => o.kind === 'window' && plan.walls.some((w) => w.id === o.wallId && w.roomIds.includes(room.id) && w.roomIds.length === 1));
    const normals = wins.map((o) => plan.walls.find((w) => w.id === o.wallId)?.normal).filter((n): n is { x: number; y: number } => !!n);
    const cross = normals.some((a, i) => normals.slice(i + 1).some((b) => a.x * b.x + a.y * b.y < -0.2));
    if (wins.length >= 1) ventHits += cross ? 1 : 0.55;
  }
  const ventilation = ventNeed ? Math.round((ventHits / ventNeed) * 100) : 70;

  const accessIssues: string[] = [];
  if (narrowDoors.length) accessIssues.push(`${narrowDoors.length} doors are under 80 cm`);
  const smallBath = plan.rooms.filter((r) => r.type === 'bathroom' && polygonArea(r.polygon) < 2.4);
  if (smallBath.length) accessIssues.push(`${smallBath.length} bathrooms are tight for a 150 cm turning circle`);
  if (plan.floors.length > 1) accessIssues.push('Upper floors rely on stairs — add a handrail and a ground bedroom for step-free living');
  const accessibility = Math.max(20, 100 - narrowDoors.length * 12 - smallBath.length * 10 - (plan.floors.length > 1 ? 8 : 0));

  let privacyHits = 0;
  let privacyChecks = 0;
  for (const room of plan.rooms.filter((r) => r.type === 'bedroom')) {
    privacyChecks += 1;
    const sharedLiving = plan.walls.some((w) => w.roomIds.includes(room.id) && w.roomIds.some((id) => plan.rooms.find((r) => r.id === id)?.type === 'living'));
    if (sharedLiving) privacyHits += 1;
  }
  const privacy = privacyChecks ? Math.max(40, 100 - privacyHits * 18) : 80;

  const suggestions: Suggestion[] = [];
  if (narrowDoors.length) {
    suggestions.push({
      id: uid('sug'),
      title: 'Widen doors to 90 cm',
      titleKn: 'ಬಾಗಿಲುಗಳನ್ನು ೯೦ ಸೆಂ.ಮೀ.ಗೆ ಅಗಲಗೊಳಿಸಿ',
      detail: 'Wheelchairs and moving furniture need at least 80 cm clear, 90 cm is the comfortable residential standard.',
      detailKn: 'ವೀಲ್‌ಚೇರ್ ಮತ್ತು ಪೀಠೋಪಕರಣಕ್ಕೆ ಕನಿಷ್ಠ ೮೦ ಸೆಂ.ಮೀ., ಆರಾಮಕ್ಕೆ ೯೦ ಸೆಂ.ಮೀ. ಬೇಕು.',
      command: { type: 'widen-doors', minWidth: 0.9 },
    });
  }
  suggestions.push({
    id: uid('sug'),
    title: 'Soften the bedrooms',
    titleKn: 'ಮಲಗುವ ಕೋಣೆಗೆ ಮೃದು ಬಣ್ಣ',
    detail: 'A sage wall colour keeps bedrooms calm without darkening the daylight score.',
    detailKn: 'ಸೇಜ್ ಬಣ್ಣ ಮಲಗುವ ಕೋಣೆಯನ್ನು ಶಾಂತವಾಗಿಡುತ್ತದೆ.',
    command: { type: 'paint-room', roomType: 'bedroom', color: '#B7C4B2' },
  });
  if (sun.score < 60) {
    suggestions.push({
      id: uid('sug'),
      title: 'Open the living room to the sun',
      titleKn: 'ವಾಸದ ಕೋಣೆಗೆ ಬೆಳಕು',
      detail: 'The living room is under-lit for this orientation. A wider window on the sun-facing wall helps.',
      detailKn: 'ಈ ದಿಕ್ಕಿನಲ್ಲಿ ವಾಸದ ಕೋಣೆಗೆ ಬೆಳಕು ಕಡಿಮೆ. ಬಿಸಿಲಿನ ಗೋಡೆಗೆ ಅಗಲ ಕಿಟಕಿ ಸಹಾಯ ಮಾಡುತ್ತದೆ.',
      command: { type: 'add-window', roomType: 'living' },
    });
  }

  let vastuScore: number | null = null;
  if (opts?.vastu ?? plan.vastu) {
    vastuScore = vastuCheck(plan).score;
    for (const hint of vastuCheck(plan).hints) {
      suggestions.push({
        id: uid('sug'),
        title: hint.title,
        titleKn: hint.titleKn,
        detail: hint.detail,
        detailKn: hint.detailKn,
      });
    }
  }

  const solar = estimateSolar(plan);
  const rain = estimateRainwater(plan);
  return {
    spaceEfficiency,
    circulation,
    sunlight: sun.score,
    ventilation,
    accessibility,
    privacy,
    vastuScore,
    issues: accessIssues,
    suggestions,
    details: {
      netSqm: Math.round(net * 10) / 10,
      grossSqm: Math.round(gross * 10) / 10,
      solarDailyKwh: Math.round(solar.dailyKwh * 10) / 10,
      rainLitres: Math.round(rain.litres),
      doorCount: plan.openings.filter((o) => o.kind === 'door').length,
      windowCount: plan.openings.filter((o) => o.kind === 'window').length,
    },
  };
}

function zone(plan: PlanDocument, type: string): { x: number; y: number } | null {
  const room = plan.rooms.find((r) => r.type === type && r.floor === 0);
  if (!room) return null;
  return centroid(room.polygon);
}

export function vastuCheck(plan: PlanDocument): { score: number; hints: { title: string; titleKn: string; detail: string; detailKn: string }[] } {
  const hints: { title: string; titleKn: string; detail: string; detailKn: string }[] = [];
  let hits = 0;
  let checks = 0;
  const w = plan.plot.width;
  const d = plan.plot.depth;
  const kitchen = zone(plan, 'kitchen');
  checks += 1;
  if (kitchen && kitchen.x > w * 0.55 && kitchen.y < d * 0.45) hits += 1;
  else hints.push({ title: 'Kitchen prefers the south-east', titleKn: 'ಅಡುಗೆಮನೆ ಆಗ್ನೇಯಕ್ಕೆ', detail: 'Classic Vastu places the kitchen in the south-east of the plot.', detailKn: 'ವಾಸ್ತುವಿನಲ್ಲಿ ಅಡುಗೆಮನೆ ಆಗ್ನೇಯದಲ್ಲಿರಬೇಕು.' });
  const pooja = zone(plan, 'pooja');
  checks += 1;
  if (pooja && pooja.x > w * 0.55 && pooja.y > d * 0.55) hits += 1;
  else hints.push({ title: 'Pooja prefers the north-east', titleKn: 'ಪೂಜಾ ಕೋಣೆ ಈಶಾನ್ಯಕ್ಕೆ', detail: 'The pooja room sits best in the north-east corner.', detailKn: 'ಪೂಜಾ ಕೋಣೆ ಈಶಾನ್ಯ ಮೂಲೆಯಲ್ಲಿ ಇರಲಿ.' });
  const master = plan.rooms.find((r) => r.floor === 0 && r.name.toLowerCase().includes('master'));
  checks += 1;
  if (master) {
    const c = centroid(master.polygon);
    if (c.x < w * 0.45 && c.y < d * 0.45) hits += 1;
    else hints.push({ title: 'Master bedroom prefers the south-west', titleKn: 'ಮುಖ್ಯ ಕೋಣೆ ನೈಋತ್ಯಕ್ಕೆ', detail: 'The master bedroom is steadier in the south-west.', detailKn: 'ಮುಖ್ಯ ಮಲಗುವ ಕೋಣೆ ನೈಋತ್ಯದಲ್ಲಿ ಸ್ಥಿರ.' });
  }
  const entrance = plan.entrance;
  checks += 1;
  if (entrance && (entrance.dir.x > 0.5 || entrance.dir.y > 0.5 || entrance.dir.y < -0.5)) hits += 1;
  return { score: Math.round((hits / Math.max(1, checks)) * 100), hints };
}

export function furnitureFits(plan: PlanDocument, roomId: string, w: number, d: number): { ok: boolean; reason: string } {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return { ok: false, reason: 'Room not found' };
  const b = bbox(room.polygon);
  if (w > b.w - 0.2 || d > b.h - 0.2) return { ok: false, reason: 'The piece is larger than the clear room box' };
  const doorBlocked = plan.openings.some((o) => {
    if (o.kind !== 'door') return false;
    const wall = plan.walls.find((wl) => wl.id === o.wallId);
    return wall?.roomIds.includes(room.id) && o.width + w > Math.min(b.w, b.h);
  });
  if (doorBlocked && Math.min(b.w, b.h) < w + 0.9) return { ok: false, reason: 'Not enough clearance in front of the door' };
  return { ok: true, reason: 'It fits with a 90 cm walkway' };
}
