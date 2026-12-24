import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { drain } from '../../shared/util/background';
import { dressCity, MURAL_EVERY_M } from './city-dressing';

/** La route suit l'axe x, en z = 0. */
const road = (_x: number, z: number) => Math.abs(z);
/** Un immeuble de 12 × 12 m à pignons dégagés, à 9 m de la route. */
const house = (x: number, o: Partial<CityBuilding> = {}): CityBuilding => ({ x, z: 15, w: 12, d: 12, angle: 0, wallM: 10, wall: 0, flat: true, ...o });
const murals = (buildings: CityBuilding[], near: { x: number; z: number }[] = []) =>
  [...drain(dressCity(buildings, road, [], near)).dressing].filter(([, d]) => d.mural);

describe('ce que la ville accroche à ses immeubles', () => {
  it('rend la main au fil d’une grande ville', () => {
    const steps = dressCity(Array.from({ length: 400 }, (_, i) => house(i * 30)), road, [], []);
    let pauses = 0;
    while (!steps.next().done) pauses++;
    expect(pauses).toBeGreaterThanOrEqual(10);
  });

  it('rattache chaque devanture à son immeuble', () => {
    const b = house(0);
    const { dressing, storefronts } = drain(dressCity([b], road, [{ x: 0, z: 9, kind: 'cafe' }], []));
    expect(storefronts).toHaveLength(1);
    expect(dressing.get(b)!.shops).toEqual([{ kind: 'cafe', face: storefronts[0]!.face, from: storefronts[0]!.from, to: storefronts[0]!.to }]);
  });

  it('peint un pignon, jamais la façade sur rue ni l’arrière', () => {
    const [[, d], ...more] = murals([house(0)]) as unknown as [[CityBuilding, { mural: { face: number } }]];
    expect(more).toEqual([]);
    expect([1, 3]).toContain(d.mural.face);
  });

  it('pas sur un mur collé au voisin : il prend l’autre pignon', () => {
    const [[, d]] = murals([house(0), house(13, { wallM: 6, flat: false })]) as unknown as [[CityBuilding, { mural: { face: number } }]];
    expect(d.mural.face).toBe(3);
  });

  it('ni sur une maison basse, ni sur un mur trop long pour sa hauteur, ni loin de la route', () => {
    expect(murals([house(0, { wallM: 6, flat: false })])).toEqual([]);
    expect(murals([house(0, { d: 40 })])).toEqual([]);
    expect(murals([house(0, { z: 80 })])).toEqual([]);
  });

  it('les espace, et varie les dessins', () => {
    const list = murals([0, 40, 80, 300, 600, 900, 1200].map((x) => house(x)));
    const xs = list.map(([b]) => b.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(MURAL_EVERY_M);
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(new Set(list.map(([, d]) => d.mural!.design)).size).toBe(4);
  });

  it('préfère le pignon qui donne sur une rue transversale', () => {
    const list = murals([house(0), house(60)], [{ x: 72, z: 6 }]);
    expect(list.map(([b]) => b.x)).toEqual([60]);
    expect(list[0]![1].mural!.face).toBe(1);
  });
});
