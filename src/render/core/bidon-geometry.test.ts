import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bidonGeometries } from './bidon-geometry';
import { BIDON_LENGTH, BIDON_PROFILE, BIDON_RADIUS } from './bidon-profile';

const box = (g: THREE.BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};

describe('bidon de décor', () => {
  it('se pose sur son fond et monte à la hauteur demandée, bouchon au-dessus du corps et plus étroit', () => {
    const { body, cap } = bidonGeometries(0.2);
    expect(box(body).min.y).toBeCloseTo(0, 5);
    expect(box(cap).max.y).toBeCloseTo(0.2, 5);
    expect(box(cap).min.y).toBeGreaterThanOrEqual(box(body).max.y - 1e-6);
    expect(box(cap).max.x).toBeLessThan(box(body).max.x);
  });

  it('a la silhouette d’un vrai : une gorge où se loge le porte-bidon, sous une épaule', () => {
    const radiusAt = (y: number) => BIDON_PROFILE.find(([s]) => Math.abs(s - y) < 1e-6)![1];
    expect(radiusAt(0.124)).toBeLessThan(BIDON_RADIUS - 0.003);
    expect(radiusAt(0.152)).toBeCloseTo(BIDON_RADIUS, 4);
    expect(BIDON_PROFILE.at(-1)![0]).toBe(BIDON_LENGTH);
  });
});
