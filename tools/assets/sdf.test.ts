import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { largestPiece, simplify } from './sdf.ts';

describe('largestPiece', () => {
  it('ne garde que le plus grand morceau d’un maillage : les îlots détachés disparaissent', () => {
    // Deux triangles qui se touchent (0-1-2, 1-2-3) et un triangle isolé (4-5-6).
    const kept = largestPiece(new Uint32Array([0, 1, 2, 1, 2, 3, 4, 5, 6]));
    expect([...kept]).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it('laisse intact un maillage d’un seul morceau', () => {
    const one = new Uint32Array([0, 1, 2, 2, 3, 0]);
    expect([...largestPiece(one)]).toEqual([...one]);
  });
});

describe('simplify : attributs en plus des normales', () => {
  // Plan de 40 × 40 mm au pas de 1 mm, traversé par une bande de teinte courbe, comme l'arc d'un sourcil (0 → 1 en 2 mm).
  const mid = (y: number) => 0.005 * Math.sin(y / 0.006);
  const N = 41;
  const points = Array.from({ length: N * N }, (_, i) => ({ p: new Vector3((i % N) * 0.001 - 0.02, Math.floor(i / N) * 0.001 - 0.02, 0), r: 0 }));
  const indices: number[] = [];
  for (let j = 0; j + 1 < N; j++)
    for (let i = 0; i + 1 < N; i++) {
      const a = j * N + i;
      indices.push(a, a + 1, a + N, a + 1, a + N + 1, a + N);
    }
  const values = (tint: boolean) => {
    const v = new Float32Array(points.length * 4);
    points.forEach(({ p }, k) => v.set([0, 0, 1, tint ? Math.min(1, Math.max(0, (p.x - mid(p.y) + 0.001) / 0.002)) : 0], k * 4));
    return v;
  };
  const nearBand = (s: { points: { p: Vector3 }[] }) => s.points.filter(({ p }) => Math.abs(p.x - mid(p.y)) < 0.0015).length;

  it('garde des sommets là où un attribut change vite', async () => {
    const flat = await simplify(points, indices, 20, 0.001, undefined, { values: values(false), weight: 1, weights: [1, 1, 1, 1] });
    const banded = await simplify(points, indices, 20, 0.001, undefined, { values: values(true), weight: 1, weights: [1, 1, 1, 1] });
    expect(nearBand(banded)).toBeGreaterThan(nearBand(flat) + 6);
  });
});
