import { describe, expect, it } from 'vitest';
import { analysePlan } from './analysis';
import { CATALOG } from './catalog';
import { applyCommand, parseCommand } from './commands';
import { estimateCost } from './cost';
import { formatLakhCrore } from './format';
import { bomToCsv, planToDxf } from './io';
import { generatePlan, templateInputs, validatePlan } from './planBuild';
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
});
