import { describe, expect, it } from 'vitest';
import { analysePlan } from './analysis';
import { CATALOG } from './catalog';
import { applyCommand, parseCommand } from './commands';
import { estimateCost } from './cost';
import { formatLakhCrore } from './format';
import { bomToCsv, planToDxf } from './io';
import { MAX_FLOORS, blueprintExtractionSchema } from './schemas';
import { blueprintExtractionToPlan, generatePlan, templateInputs, validatePlan } from './planBuild';
import { analyseSun } from './sun';

describe('plan generator', () => {
  it('ships 8 templates that tile, connect, and do not overlap', () => {
    expect(templateInputs()).toHaveLength(8);
    for (const t of templateInputs()) {
      const plan = generatePlan(t.input);
      const check = validatePlan(plan);
      expect(check.overlaps, t.id).toBe(0);
      expect(check.coverage, t.id).toBeGreaterThan(0.9);
      expect(check.unreachable, t.id).toEqual([]);
      expect(plan.walls.length).toBeGreaterThan(4);
      expect(plan.openings.some((o) => o.kind === 'door')).toBe(true);
      expect(plan.furniture.length).toBeGreaterThan(3);
    }
  });

  it('keeps an east-facing entrance on the east side', () => {
    const plan = generatePlan({
      plotWidth: 12,
      plotDepth: 14,
      floors: 1,
      bhk: 3,
      facing: 'E',
      vastu: false,
      budget: 1,
    });
    expect(plan.entrance).toBeTruthy();
    expect(plan.entrance!.dir.x).toBeGreaterThan(0.7);
  });
});

describe('catalog, cost, sun, commands', () => {
  it('has 60+ catalog items and a rupee estimate', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(60);
    const plan = generatePlan({ plotWidth: 10, plotDepth: 12, floors: 1, bhk: 2, facing: 'S', vastu: false, budget: 3_000_000 });
    const cost = estimateCost(plan);
    expect(cost.total).toBeGreaterThan(cost.construction);
    expect(cost.gst).toBeGreaterThan(0);
    expect(cost.overBudget).toBe(true);
    expect(formatLakhCrore(cost.total)).toMatch(/₹|Cr|L/);
    expect(bomToCsv(plan, cost)).toContain('furniture');
    expect(planToDxf(plan)).toContain('LINE');
  });

  it('scores daylight and applies a paint command', () => {
    const plan = generatePlan({ plotWidth: 10, plotDepth: 12, floors: 1, bhk: 2, facing: 'S', vastu: true, budget: 9_000_000 });
    const sun = analyseSun(plan, new Date('2026-06-21T12:00:00+05:30'));
    expect(sun.path.length).toBeGreaterThan(8);
    expect(sun.score).toBeGreaterThanOrEqual(0);
    const report = analysePlan(plan, { vastu: true });
    expect(report.spaceEfficiency).toBeGreaterThan(40);
    const cmd = parseCommand('paint the bedroom sage green');
    expect(cmd?.type).toBe('paint-room');
    const next = applyCommand(plan, cmd!);
    expect(next.rooms.find((r) => r.type === 'bedroom')?.materials.wall).toBe('#B7C4B2');
    expect(parseCommand('ವಾಸದ ಕೋಣೆ ದೊಡ್ಡದು ಮಾಡು')?.type).toBe('resize-room');
  });

  it('supports configurable multi-floor plans and blueprint extraction mapping', () => {
    const plan5 = generatePlan({ plotWidth: 10, plotDepth: 12, floors: 5, bhk: 2, facing: 'E', vastu: false, budget: 25_000_000 });
    expect(plan5.floors).toHaveLength(5);
    expect(plan5.floors.length).toBeLessThanOrEqual(MAX_FLOORS);
    expect(plan5.rooms.some((r) => r.floor === 4)).toBe(true);

    const parsed = blueprintExtractionSchema.parse({
      floorCount: 2,
      orientation: 'E',
      unit: 'm',
      defaultWallThicknessM: 0.22,
      floors: [
        { level: 0, name: 'Ground', heightM: 3.1, confidence: 0.9 },
        { level: 1, name: 'First Floor', heightM: 3.0, confidence: 0.85 },
      ],
      rooms: [
        { name: 'Living Hall', type: 'living', floor: 0, x: 0, y: 0, w: 5, h: 4, confidence: 0.92 },
        { name: 'Kitchen', type: 'kitchen', floor: 0, x: 5, y: 0, w: 4, h: 4, confidence: 0.88 },
        { name: 'Master Suite', type: 'bedroom', floor: 1, x: 0, y: 0, w: 5, h: 4, confidence: 0.8 },
      ],
      stairs: [{ floor: 0, x: 4, y: 0.5, w: 1.1, d: 2.6, direction: 'E', steps: 16 }],
      openings: [{ floor: 0, kind: 'door', x: 5, y: 2, widthM: 0.9, connectsRooms: ['Living Hall', 'Kitchen'] }],
      overallConfidence: 0.87,
      warnings: [],
    });
    const bpPlan = blueprintExtractionToPlan(parsed, { plotWidth: 9, plotDepth: 8, name: 'BP Villa' });
    expect(bpPlan.floors).toHaveLength(2);
    expect(bpPlan.rooms.filter((r) => r.floor === 0)).toHaveLength(2);
    expect(bpPlan.rooms.filter((r) => r.floor === 1)).toHaveLength(1);
    expect(bpPlan.rooms.find((r) => r.name === 'Master Suite')?.floor).toBe(1);
    expect(bpPlan.stairs[0]?.direction).toBe('E');
    const sharedDoor = bpPlan.openings.find((opening) => {
      if (opening.kind !== 'door' || Math.abs(opening.width - 0.9) > 0.05) return false;
      const wall = bpPlan.walls.find((item) => item.id === opening.wallId);
      if (!wall) return false;
      const vertical = Math.abs(wall.a.x - wall.b.x) < 0.05 && Math.abs(wall.a.x - 5) < 0.05;
      return vertical && opening.offset > 1 && opening.offset < 2.2;
    });
    expect(sharedDoor).toBeTruthy();
  });
});
