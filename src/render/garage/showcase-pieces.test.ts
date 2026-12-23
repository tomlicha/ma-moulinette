import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { PlaceKind } from '../../domain/garage/showcase';
import { showcasePiece } from './showcase-pieces';

const U = 0.09;
const KINDS: PlaceKind[] = ['gold', 'silver', 'medal', 'hidden'];

const boxesOf = (kind: PlaceKind) => {
  const g = showcasePiece(kind, U);
  g.updateMatrixWorld(true);
  return g.children.map((c) => new THREE.Box3().setFromObject(c).expandByScalar(1e-4));
};

describe('objets de la vitrine', () => {
  it.each(KINDS)('%s : posé sur sa tablette, et d’un seul tenant (rien ne flotte à côté)', (kind) => {
    const boxes = boxesOf(kind);
    expect(Math.min(...boxes.map((b) => b.min.y))).toBeCloseTo(0, 3);
    const joined = new Set([0]);
    for (const i of joined) boxes.forEach((b, j) => b.intersectsBox(boxes[i]!) && joined.add(j));
    expect(joined.size).toBe(boxes.length);
  });

  it.each(KINDS)('%s : tient dans sa place', (kind) => {
    const all = boxesOf(kind).reduce((a, b) => a.union(b));
    expect(all.max.x - all.min.x).toBeLessThanOrEqual(U);
    expect(all.max.y).toBeLessThanOrEqual(U * 1.85);
    expect(Math.max(-all.min.z, all.max.z)).toBeLessThanOrEqual(U * 0.55);
  });

  it('une coupe dorée se distingue d’une argentée autrement que par la couleur : elle est plus haute', () => {
    const top = (k: PlaceKind) => Math.max(...boxesOf(k).map((b) => b.max.y));
    expect(top('gold')).toBeGreaterThan(top('silver') + U * 0.1);
  });
});
