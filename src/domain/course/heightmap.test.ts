import { describe, expect, it } from 'vitest';
import { covers, heightAt, layeredHeightAt, lowest, type Heightmap } from './heightmap';

/** 3 × 3 échantillons tous les 10 m : l'altitude vaut x + 2 z. */
const plane: Heightmap = { x0: 0, z0: 0, cellM: 10, cols: 3, rows: 3, alts: [0, 10, 20, 20, 30, 40, 40, 50, 60] };

describe('Heightmap', () => {
  it('interpole entre les échantillons et rend un plan exactement', () => {
    expect(heightAt(plane, 0, 0)).toBeCloseTo(0, 6);
    expect(heightAt(plane, 15, 5)).toBeCloseTo(25, 6);
    expect(heightAt(plane, 20, 20)).toBeCloseTo(60, 3);
  });

  it('au-delà du bord, garde l’altitude du bord', () => {
    expect(heightAt(plane, -50, 0)).toBeCloseTo(0, 6);
    expect(heightAt(plane, 100, 10)).toBeCloseTo(40, 3);
    expect(covers(plane, 5, 5)).toBe(true);
    expect(covers(plane, 25, 5)).toBe(false);
  });

  it('donne la plus basse altitude', () => {
    expect(lowest(plane)).toBe(0);
  });

  it('prend la grille la plus fine qui couvre le point, avec un fondu à son bord', () => {
    const coarse: Heightmap = { x0: -1000, z0: -1000, cellM: 1000, cols: 3, rows: 3, alts: new Array(9).fill(500) };
    const fine: Heightmap = { x0: 0, z0: 0, cellM: 100, cols: 11, rows: 11, alts: new Array(121).fill(100) };
    expect(layeredHeightAt([fine, coarse], 500, 500, 200)).toBeCloseTo(100, 6); // au cœur de la grille fine
    expect(layeredHeightAt([fine, coarse], -10, 500, 200)).toBeCloseTo(500, 6); // hors d'elle
    const edge = layeredHeightAt([fine, coarse], 100, 500, 200); // à mi-fondu
    expect(edge).toBeGreaterThan(100);
    expect(edge).toBeLessThan(500);
  });
});
