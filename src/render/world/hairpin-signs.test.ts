import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { hairpinSigns } from './hairpin-signs';
import { ROAD_HALF, WorldLayout } from './world-layout';

describe('panneaux des virages', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);
  const signs = hairpinSigns(layout);

  it('un panneau par virage de l’Alpe, du 21 au 1, à l’altitude du virage', () => {
    expect(signs.map((s) => s.number)).toEqual(Array.from({ length: 21 }, (_, i) => 21 - i));
    expect(Math.round(signs[0]!.altitude)).toBeGreaterThan(760);
    expect(signs[20]!.altitude).toBeGreaterThan(signs[0]!.altitude);
  });

  it('chacun au bord de la chaussée, hors d’elle, et tourné vers elle', () => {
    for (const s of signs) {
      const road = layout.nearestRoad(s.x, s.z);
      expect(road.dist).toBeGreaterThan(ROAD_HALF + 0.5);
      expect(road.dist).toBeLessThan(ROAD_HALF + 3);
      // Un pas dans la direction du panneau rapproche de la route.
      const ahead = layout.nearestRoad(s.x + Math.cos(s.facing), s.z + Math.sin(s.facing));
      expect(ahead.dist).toBeLessThan(road.dist);
    }
  });

  it('aucun panneau sur les routes sans virage numéroté (le Col des Érables a les siens sans numéro)', () => {
    const d211 = COL_DES_ERABLES.edges.get('alpe-d211')!;
    for (const s of signs) {
      const hit = layout.nearestRoad(s.x, s.z);
      expect(layout.edges[hit.edge]).toBe(d211);
    }
  });
});
