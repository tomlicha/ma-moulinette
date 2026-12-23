import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { buildFenceSteps } from './world';
import { WorldLayout } from './world-layout';

describe('clôture par étapes', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);

  it('rend la main en chemin : aucune tranche ne pose tous les piquets d’un coup', () => {
    const steps = buildFenceSteps(layout);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    const [posts, rails] = r.value.children as THREE.InstancedMesh[];
    expect(posts!.count).toBeGreaterThan(1000);
    expect(pauses).toBeGreaterThanOrEqual(Math.floor(posts!.count / 512));
    // Deux lisses par portée entre deux piquets voisins d'un même tronçon : moins que le double des piquets.
    expect(rails!.count).toBeGreaterThan(posts!.count);
    expect(rails!.count).toBeLessThan(2 * posts!.count);
  });
});
