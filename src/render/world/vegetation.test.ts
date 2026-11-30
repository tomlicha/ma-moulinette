import { describe, expect, it } from 'vitest';
import { CLIFF_NORMAL_Y, forestCover, rockiness, treeMinNormalY } from './vegetation';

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
