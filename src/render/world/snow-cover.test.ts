import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { coverWithSnow } from './snow-cover';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

describe('coverWithSnow', () => {
  const layout = new WorldLayout(COL_DES_ERABLES);

  it('ne touche à rien hors de la saison', () => {
    const m = new THREE.MeshStandardNodeMaterial();
    const before = m.setupVariants;
    coverWithSnow(m, WinterMask.of(layout, false));
    expect(m.setupVariants).toBe(before);
    expect(m.userData.snow).toBeUndefined();
  });

  it('pose la neige après la couleur propre de chaque instance, une seule fois', () => {
    const m = new THREE.MeshStandardNodeMaterial();
    const before = m.setupVariants;
    const mask = WinterMask.of(layout, true);
    coverWithSnow(m, mask);
    const wrapped = m.setupVariants;
    expect(wrapped).not.toBe(before);
    expect(m.userData.snow).toBe(true);
    coverWithSnow(m, mask);
    expect(m.setupVariants).toBe(wrapped);
  });
});
