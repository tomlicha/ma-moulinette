import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import type { Storefront } from './storefronts';
import { terraceItems } from './terraces';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const fronts = drain(buildCityBuildings(layout, [])).userData.storefronts as Storefront[];
const free = () => true;
const terraces = terraceItems(layout, fronts, free);

describe('les terrasses', () => {
  it('se posent devant des cafés et des restos, jamais devant un dépanneur', () => {
    expect(terraces.length).toBeGreaterThan(0);
    expect(terraces.length).toBeLessThanOrEqual(fronts.filter((f) => f.kind !== 'depanneur').length);
    for (const t of terraces) {
      const near = fronts.filter((f) => Math.hypot(f.x - t.x, f.z - t.z) < 1.5);
      expect(near.some((f) => f.kind !== 'depanneur')).toBe(true);
    }
  });

  it('restent hors de la chaussée et de la bordure', () => {
    for (const t of terraces) expect(layout.nearestRoad(t.x, t.z).dist).toBeGreaterThanOrEqual(6.6);
  });

  it('aucune sur une place prise, ni sous la neige', () => {
    expect(terraceItems(layout, fronts, () => false)).toEqual([]);
    expect(terraceItems(layout, fronts, free, () => 1)).toEqual([]);
  });
});
