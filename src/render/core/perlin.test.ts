import { describe, expect, it } from 'vitest';
import { bakeNoiseRows, perlin, perlinTile, perlinVec3 } from './perlin';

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
