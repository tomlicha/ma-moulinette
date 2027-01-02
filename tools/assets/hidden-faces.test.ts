import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { compact, dropHidden } from './hidden-faces.ts';
import { MeshBuilder } from './mesh.ts';

type V = [number, number, number];
const skin = { joints: [0], weights: [1] };
const quad = (b: MeshBuilder, region: number, p: V[]) =>
  b.addMesh(
    p.map((v) => ({ p: new Vector3(...v), n: new Vector3(0, 0, 1), region, skin })),
    [0, 1, 2, 0, 2, 3],
  );

/** Un cube de demi-côté `h`, faces tournées dehors (ou dedans). */
function cube(b: MeshBuilder, h: number, region = 0, inward = false): MeshBuilder {
  for (const axis of [0, 1, 2]) {
    for (const s of [-1, 1]) {
      const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
      const corner = (a: number, c: number): V => {
        const v: V = [0, 0, 0];
        v[axis] = s * h;
        v[u] = a * h;
        v[w] = c * h;
        return v;
      };
      const ring = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      quad(b, region, s > 0 !== inward ? ring : ring.reverse());
    }
  }
  return b;
}

describe('faces qu’on ne voit jamais', () => {
  it('retire le cube enfermé dans un autre', () => {
    const b = cube(cube(new MeshBuilder(), 0.1), 0.05);
    expect(dropHidden(b, { from: 0, to: b.triangleCount, occluders: 'self' })).toEqual({ before: 24, after: 12 });
    expect(b.triangleCount).toBe(12);
  });

  it('garde un plan seul', () => {
    const b = quad(new MeshBuilder(), 0, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
    expect(dropHidden(b, { from: 0, to: 2, occluders: 'self' }).after).toBe(2);
  });

  it('une face tournée vers l’intérieur ne cache rien : le jeu ne la dessine pas', () => {
    const b = cube(cube(new MeshBuilder(), 0.1, 0, true), 0.05);
    expect(dropHidden(b, { from: 12, to: 24, occluders: 'all' }).after).toBe(12);
  });

  it('ne touche que la plage demandée, cachée par ce qui précède', () => {
    const b = cube(cube(new MeshBuilder(), 0.1), 0.05);
    const outer = b.indices.slice(0, 36);
    dropHidden(b, { from: 12, to: 24, occluders: 'all' });
    expect(b.indices).toEqual(outer);
  });

  it('retire les sommets devenus inutiles, et leurs zones, teintes et ombres avec eux', () => {
    const b = cube(cube(new MeshBuilder(), 0.1, 1), 0.05, 2);
    b.ao = b.regions.map((r) => r / 10);
    for (const r of b.regions) b.paint.push(r, 0, 0);
    dropHidden(b, { from: 0, to: 24, occluders: 'self' });
    compact(b);
    const used = new Set(b.indices).size;
    expect(b.positions.length).toBe(used * 3);
    expect(b.normals.length).toBe(used * 3);
    expect(b.joints.length).toBe(used * 4);
    expect(b.weights.length).toBe(used * 4);
    expect(new Set(b.regions)).toEqual(new Set([1]));
    expect(b.ao).toEqual(Array(used).fill(0.1));
    expect(b.paint.filter((_, i) => i % 3 === 0)).toEqual(Array(used).fill(1));
  });
});
