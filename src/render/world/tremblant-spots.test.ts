import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { placedBuildings } from './real-buildings';
import { TremblantGround } from './tremblant-spots';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const road = layout.network.edges.get('tremblant-duplessis')!;
/** La distance à l'axe du chemin Duplessis. */
const toRoad = (x: number, z: number) => {
  let best = Infinity;
  for (let s = 1900; s < 2100; s += 0.5) best = Math.min(best, Math.hypot(road.pointAt(s).x - x, road.pointAt(s).z - z));
  return best;
};

describe('la place au bord d’une route de Tremblant', () => {
  it('se prend à la distance demandée, des deux côtés, la face tournée vers la route', () => {
    for (const side of [1, -1] as const) {
      const spot = new TremblantGround(layout).put('woodpile', road, 2000, side, 8)!;
      expect(toRoad(spot.x, spot.z)).toBeCloseTo(8, 0);
      // Un mètre vers sa face (+x tourné de `yaw`) rapproche de la route.
      expect(toRoad(spot.x + Math.cos(spot.yaw), spot.z - Math.sin(spot.yaw))).toBeLessThan(7.3);
    }
  });

  it('pose le bas de l’objet sur le sol, près de la hauteur de la chaussée', () => {
    const spot = new TremblantGround(layout).put('ruralbox', road, 2000, 1, ROAD_HALF + 2.4)!;
    const p = road.pointAt(2000);
    expect(Math.abs(spot.y - layout.y(road.altitudeAt(2000), p.x, p.z))).toBeLessThan(1.5);
  });

  it('ne met pas deux objets au même endroit', () => {
    const ground = new TremblantGround(layout);
    expect(ground.put('woodpile', road, 2000, 1, 8)).toBeDefined();
    expect(ground.put('ruralbox', road, 2000, 1, 8)).toBeUndefined();
    expect(ground.spots).toHaveLength(1);
  });

  it('refuse une place déjà prise, un bâtiment et un lac', () => {
    const free = new TremblantGround(layout).put('woodpile', road, 2000, 1, 8)!;
    expect(new TremblantGround(layout, [{ x: free.x, z: free.z, r: 2 }]).put('woodpile', road, 2000, 1, 8)).toBeUndefined();
    const ground = new TremblantGround(layout);
    const house = placedBuildings()[0]!;
    expect(ground.blocked(house.x, house.z, 'woodpile')).toBe(true);
    const lake = layout.network.water.find((w) => w.id.startsWith('tremblant'))!;
    const mean = (k: 0 | 1) => lake.shore.reduce((n, p) => n + p[k], 0) / lake.shore.length;
    expect(layout.waterAt(mean(0), mean(1)).sd).toBeLessThan(0);
    expect(ground.blocked(mean(0), mean(1), 'canoes')).toBe(true);
  });
});
