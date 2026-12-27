import { describe, expect, it } from 'vitest';
import { CATALOG, buildTemplate } from '@aih/shared';
import { getRoomPlacementSuggestions, getThemeFurniture, WALKTHROUGH_THEMES } from './design';

describe('walkthrough design assistant', () => {
  it('uses only existing catalog items for every deterministic theme', () => {
    const catalogIds = new Set(CATALOG.map((item) => item.sku));
    expect(WALKTHROUGH_THEMES).toHaveLength(9);
    for (const theme of WALKTHROUGH_THEMES) {
      for (const item of getThemeFurniture(theme)) expect(catalogIds.has(item.sku)).toBe(true);
    }
  });

  it('only proposes placement changes for rooms and furniture that exist in the saved plan', () => {
    const plan = buildTemplate('2bhk');
    const room = plan.rooms[0];
    const suggestions = getRoomPlacementSuggestions(plan, room.id);
    const furnitureIds = new Set(plan.furniture.map((item) => item.id));
    expect(suggestions.every((suggestion) => furnitureIds.has(suggestion.furnitureId))).toBe(true);
    expect(getRoomPlacementSuggestions(plan, 'missing-room')).toEqual([]);
  });
});