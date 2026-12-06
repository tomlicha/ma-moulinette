import { describe, expect, it } from 'vitest';
import { bakeCubeSlices, bakeNoiseRows, perlin, perlinTile, perlinVec3 } from './perlin';

describe('bruit de Perlin (copie de MaterialX)', () => {
  it('vaut 0 sur les nœuds de la grille, comme tout bruit de gradient', () => {
    for (const [x, y, z] of [[0, 0, 0], [3, -2, 7], [-41, 5, 12]] as const) {
      expect(perlin(x, y, z)).toBeCloseTo(0, 12);
      expect(perlinVec3(x, y, z, [9, 9, 9])).toEqual([0, 0, 0]);
    }
  });

  it('reste dans [-1, 1] et varie continûment', () => {
    let max = 0;
    for (let i = 0; i < 4000; i++) {
      const x = i * 0.137 - 200;
      const y = Math.sin(i) * 30;
      const z = i * 0.071 + 15;
      const v = perlin(x, y, z);
      max = Math.max(max, Math.abs(v));
      expect(Math.abs(perlin(x + 1e-4, y, z) - v)).toBeLessThan(1e-3);
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(max).toBeGreaterThan(0.4);
  });

  it('donne trois composantes indépendantes, et toujours les mêmes', () => {
    const a = perlinVec3(12.3, -4.56, 7.89, [0, 0, 0]);
    expect(new Set(a.map((v) => v.toFixed(6))).size).toBe(3);
    expect(perlinVec3(12.3, -4.56, 7.89, [0, 0, 0])).toEqual(a);
  });

  it('se replie sur sa période : même bruit loin du départ, et raccord sans couture bord à bord', () => {
    const a = new Float32Array(4);
    const b = new Float32Array(4);
    for (const [x, z] of [[0.3, 0.7], [5.5, 2.25], [7.9, 7.95]] as const) {
      perlinTile(x, 0.37, z, 8, a);
      perlinTile(x + 8, 0.37, z - 16, 8, b);
      expect([...b]).toEqual([...a]);
    }
    // De part et d'autre du bord (x = 8 ≡ 0), le bruit est continu.
    perlinTile(8 - 1e-6, 0.37, 3.3, 8, a);
    perlinTile(1e-6, 0.37, 3.3, 8, b);
    for (let c = 0; c < 4; c++) expect(b[c]).toBeCloseTo(a[c]!, 4);
  });

  it('donne avec perlinTile les trois composantes de perlinVec3, à la maille repliée près', () => {
    const a = new Float32Array(4);
    perlinTile(2.6, 0.37, 1.2, 64, a);
    expect([a[0]!, a[1]!, a[2]!].map((v) => v.toFixed(6))).toEqual(perlinVec3(2.6, 0.37, 1.2, [0, 0, 0]).map((v) => v.toFixed(6)));
    expect(a[3]).toBeCloseTo(perlin(2.6, 0.37, 1.2), 6);
  });

  it('précalcule la texture de bruit comme perlinTile, par tranches de rangées', () => {
    const size = 32;
    const period = 4;
    const whole = new Uint8Array(size * size * 4);
    bakeNoiseRows(whole, size, period, 0.37, 0, size);
    const sliced = new Uint8Array(size * size * 4);
    for (let r = 0; r < size; r += 5) bakeNoiseRows(sliced, size, period, 0.37, r, Math.min(size, r + 5));
    expect(sliced).toEqual(whole);
    const ref = new Float32Array(4);
    for (let j = 0; j < size; j += 3) {
      for (let i = 0; i < size; i += 5) {
        perlinTile((i * period) / size, 0.37, (j * period) / size, period, ref);
        for (let c = 0; c < 4; c++) expect(Math.abs((whole[(j * size + i) * 4 + c]! / 255) * 2 - 1 - ref[c]!)).toBeLessThan(1 / 255 + 1e-9);
      }
    }
  });
});

describe('bruit de Perlin en cube qui se répète', () => {
  const size = 16;
  const period = 4;
  const per = size / period;
  const bake = () => {
    const out = new Uint8Array(size ** 3);
    bakeCubeSlices(out, size, period, 0, size);
    return out;
  };

  it('se précalcule par tranches, comme d’un seul bloc', () => {
    const whole = bake();
    const sliced = new Uint8Array(size ** 3);
    for (let z = 0; z < size; z += 3) bakeCubeSlices(sliced, size, period, z, Math.min(size, z + 3));
    expect(sliced).toEqual(whole);
  });

  it('donne le bruit de MaterialX (perlin) partout où aucune maille ne se replie', () => {
    const cube = bake();
    for (let z = 0; z < size - per; z += 3) {
      for (let y = 0; y < size - per; y += 2) {
        for (let x = 0; x < size - per; x += 3) {
          const ref = perlin(x / per, y / per, z / per);
          expect(Math.abs((cube[(z * size + y) * size + x]! / 255) * 2 - 1 - ref)).toBeLessThan(1 / 255 + 1e-9);
        }
      }
    }
  });

  it('se raccorde bord à bord, dans les trois directions', () => {
    const cube = bake();
    // Le texel qui suivrait le dernier est le premier (la texture se répète) : la valeur du dernier ne s'en écarte pas
    // plus que deux voisins quelconques.
    let step = 0;
    for (let i = 0; i < size - 1; i++) step = Math.max(step, Math.abs(cube[i]! - cube[i + 1]!));
    for (let k = 0; k < size; k += 5) {
      expect(Math.abs(cube[k * size * size + size - 1]! - cube[k * size * size]!)).toBeLessThanOrEqual(step + 8);
      expect(Math.abs(cube[(k * size + size - 1) * size]! - cube[k * size * size]!)).toBeLessThanOrEqual(step + 8);
      expect(Math.abs(cube[(size - 1) * size * size + k]! - cube[k]!)).toBeLessThanOrEqual(step + 8);
    }
  });
});

