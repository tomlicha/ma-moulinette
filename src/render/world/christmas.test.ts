import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildChristmas } from './christmas';
import { christmasLayout, FOOTPRINT_M } from './christmas-layout';
import { ROAD_HALF, WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const places = christmasLayout(layout);

describe('décor de Noël', () => {
  it('est abondant : des centaines de sapins, de sucres d’orge et de guirlandes', () => {
    expect(places.trees.length).toBeGreaterThan(600);
    expect(places.canes.length).toBeGreaterThan(1000);
    expect(places.garlands.length).toBeGreaterThan(300);
    expect(places.snowmen.length).toBeGreaterThan(100);
    expect(places.gifts.length).toBeGreaterThan(150);
  });

  it('ne pose rien sur une route ni dans l’eau', () => {
    for (const [kind, list] of [['tree', places.trees], ['cane', places.canes], ['snowman', places.snowmen], ['gift', places.gifts]] as const) {
      for (const t of list) {
        expect(layout.nearestRoad(t.x, t.z).dist, kind).toBeGreaterThanOrEqual(ROAD_HALF + FOOTPRINT_M[kind]);
        expect(layout.waterAt(t.x, t.z).sd, kind).toBeGreaterThan(FOOTPRINT_M[kind]);
      }
    }
  });

  it('ne plante aucun poteau de guirlande sur une route', () => {
    for (const { a, b } of places.garlands) {
      for (const p of [a, b]) expect(layout.nearestRoad(p.x, p.z).dist).toBeGreaterThanOrEqual(ROAD_HALF + 0.5);
    }
  });
});

describe('dessin du décor de Noël', () => {
  it('une fois placé, ne dessine que les abords du cycliste', () => {
    const { group, update } = drain(buildChristmas(places));
    const drawn = () => group.children.filter((c) => c.visible).reduce((n, c) => n + c.children.length, 0);
    const all = drawn();
    const at = places.trees[0]!;
    update(at.x, at.z);
    expect(drawn()).toBeGreaterThan(0);
    expect(drawn()).toBeLessThan(all / 8);
  });
});
