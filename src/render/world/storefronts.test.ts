import { describe, expect, it } from 'vitest';
import type { CityBuilding, Shop } from '../../domain/course/courses/montreal-city';
import { storefronts, STOREFRONT_M } from './storefronts';

/** La route suit l'axe x, en z = 0. */
const road = (_x: number, z: number) => Math.abs(z);
/** Un immeuble de `w` × 10 m, sa façade sur rue à `back` m de la route, du côté z positif. */
const house = (x: number, w = 12, back = 9): CityBuilding => ({ x, z: back + 5, w, d: 10, angle: 0, wallM: 9, wall: 0, flat: true });
const shop = (x: number, kind: Shop['kind'] = 'resto', z = 14): Shop => ({ x, z, kind });

describe('les devantures des commerces', () => {
  it('se posent sur la façade sur rue de l’immeuble le plus proche, à la hauteur du commerce', () => {
    const [f, ...more] = storefronts([house(0), house(40)], road, [shop(42)], []);
    expect(more).toEqual([]);
    expect(f!.building.x).toBe(40);
    expect(f!.kind).toBe('resto');
    expect(f!.x).toBeCloseTo(42);
    expect(f!.z).toBeCloseTo(9);
    // Tournée vers la route : son +z regarde vers z négatif.
    expect(Math.cos(f!.yaw)).toBeCloseTo(-1);
    expect(f!.to - f!.from).toBeCloseTo(STOREFRONT_M);
  });

  it('tiennent dans la façade, même pour un commerce à son bord', () => {
    const [f] = storefronts([house(0)], road, [shop(9)], []);
    expect(Math.max(Math.abs(f!.from), Math.abs(f!.to))).toBeLessThanOrEqual(6);
    expect(Math.abs(f!.x)).toBeCloseTo(6 - STOREFRONT_M / 2);
  });

  it('ne se chevauchent pas, et aucune sur une façade trop étroite ou loin de la route', () => {
    expect(storefronts([house(0)], road, [shop(0), shop(1, 'cafe')], [])).toHaveLength(1);
    expect(storefronts([house(0, 24)], road, [shop(-6), shop(6, 'cafe')], [])).toHaveLength(2);
    expect(storefronts([house(0, 4)], road, [shop(0)], [])).toEqual([]);
    expect(storefronts([house(0, 12, 45)], road, [shop(0, 'resto', 50)], [])).toEqual([]);
  });

  it('ajoute un dépanneur au coin des rues, à 600 m au moins d’un autre', () => {
    const buildings = [house(0), house(300), house(900)];
    const list = storefronts(buildings, road, [], [{ x: 8, z: 0 }, { x: 308, z: 0 }, { x: 908, z: 0 }, { x: 5000, z: 0 }]);
    expect(list.map((f) => [f.kind, f.building.x])).toEqual([['depanneur', 0], ['depanneur', 900]]);
    // Contre le coin de la rue.
    expect(list[0]!.x).toBeCloseTo(6 - STOREFRONT_M / 2);
  });
});
