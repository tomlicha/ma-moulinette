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
    const before = m.setupDiffuseColor;
    coverWithSnow(m, WinterMask.of(layout, false));
    expect(m.setupDiffuseColor).toBe(before);
    expect(m.userData.snow).toBeUndefined();
  });

  it('pose la neige après la couleur propre de chaque instance, une seule fois', () => {
    const m = new THREE.MeshStandardNodeMaterial();
    const before = m.setupDiffuseColor;
    const mask = WinterMask.of(layout, true);
    coverWithSnow(m, mask);
    const wrapped = m.setupDiffuseColor;
    expect(wrapped).not.toBe(before);
    expect(m.userData.snow).toBe(true);
    coverWithSnow(m, mask);
    expect(m.setupDiffuseColor).toBe(wrapped);
  });

  it('donne à chaque neige sa clé de programme, que le cache de three.js lit', () => {
    const mask = WinterMask.of(layout, true);
    const a = new THREE.MeshStandardNodeMaterial();
    const b = new THREE.MeshStandardNodeMaterial();
    const c = new THREE.MeshStandardNodeMaterial();
    coverWithSnow(a, mask);
    coverWithSnow(b, mask);
    coverWithSnow(c, mask, { flat: [0, 0.3] });
    const key = (m: THREE.Material) => (m as unknown as { snowKey?: string }).snowKey;
    expect(Object.keys(a)).toContain('snowKey');
    expect(key(a)).toBe(key(b));
    expect(key(c)).not.toBe(key(a));
  });
});
