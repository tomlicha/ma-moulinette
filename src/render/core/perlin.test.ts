import { describe, expect, it } from 'vitest';
import { perlin, perlinVec3 } from './perlin';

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
});
