import { describe, expect, it } from 'vitest';
import { CLIFF_NORMAL_Y, forestCover, rockiness, STREET_TREE_CHANCE, STREET_TREES_FROM_M, STREET_TREES_TO_M, treeMinNormalY, urbanTreeChance } from './vegetation';
import { ROAD_HALF } from './world-layout';

/** Composante verticale de la normale d'une pente de `deg` degrés. */
const ny = (deg: number) => Math.cos((deg * Math.PI) / 180);

describe('vegetation', () => {
  it('laisse pousser des arbres sur les versants de 45° en vraie montagne, pas dans le pays inventé', () => {
    expect(rockiness(ny(45))).toBeGreaterThan(0.3);
    expect(ny(45)).toBeLessThan(treeMinNormalY(0));
    expect(ny(45)).toBeGreaterThan(treeMinNormalY(1));
  });

  it('ne plante aucun arbre là où la vraie montagne montre sa roche (59°, seuil de `cliffRock`)', () => {
    expect(ny(59)).toBeLessThan(treeMinNormalY(1));
    expect(CLIFF_NORMAL_Y).toBeLessThan(treeMinNormalY(1));
  });

  it('réserve la roche des vraies montagnes aux parois : un versant de 50° reste vert et boisé', () => {
    expect(ny(50)).toBeGreaterThan(CLIFF_NORMAL_Y);
    expect(ny(50)).toBeGreaterThan(treeMinNormalY(1));
  });

  it('ne change rien au pays inventé', () => {
    expect(treeMinNormalY(0)).toBe(0.72);
    expect(rockiness(0.69)).toBeCloseTo(0.5, 1);
    expect(rockiness(ny(56))).toBe(1);
  });

  it('boise les trois quarts d\'une vraie montagne, moins de la moitié du pays inventé', () => {
    let home = 0;
    let wild = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const x = (i % 63) * 97.3;
      const z = Math.floor(i / 63) * 101.9;
      home += forestCover(x, z, 0) > 0.5 ? 1 : 0;
      wild += forestCover(x, z, 1) > 0.5 ? 1 : 0;
    }
    expect(home / n).toBeLessThan(0.45);
    expect(wild / n).toBeGreaterThan(0.5);
    expect(wild - home).toBeGreaterThan(0.15 * n);
  });
});

describe('arbres de rue', () => {
  it('bordent la chaussée à la distance où le décor commence à planter (7 m du bord) et à 14 m du bord au plus', () => {
    expect(STREET_TREES_FROM_M).toBe(ROAD_HALF + 7);
    expect(STREET_TREES_TO_M).toBe(ROAD_HALF + 14);
  });

  it('ne changent rien hors de la ville', () => {
    expect(urbanTreeChance(0.8, 0, 20)).toBe(0.8);
    expect(urbanTreeChance(0.3, 0, ROAD_HALF + 10)).toBe(0.3);
  });

  it('en pleine ville : aucun arbre loin de la rue, quelques-uns le long du trottoir, aucun contre la chaussée', () => {
    expect(urbanTreeChance(0.8, 1, 40)).toBe(0);
    expect(urbanTreeChance(0.8, 1, ROAD_HALF + 10)).toBe(STREET_TREE_CHANCE);
    expect(urbanTreeChance(0.8, 1, ROAD_HALF + 5)).toBe(0);
    expect(urbanTreeChance(0.8, 1, Infinity)).toBe(0);
  });

  it('au fondu, les arbres du décor se raréfient en proportion', () => {
    expect(urbanTreeChance(0.8, 0.5, 100)).toBeCloseTo(0.4);
    expect(urbanTreeChance(0.8, 0.25, 100)).toBeCloseTo(0.6);
  });

  it('restent une chance valable (de 0 à 1) à toute distance et à toute part de ville', () => {
    for (const urban of [0, 0.2, 0.5, 1]) {
      for (const d of [8, 11, 15, 30, 100]) {
        const c = urbanTreeChance(0.9, urban, d);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
  });
});
