import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { releasable } from './release';

describe('releasable', () => {
  it('détache le moteur des textures qui lui survivent, puis le détruit', () => {
    const shared = new THREE.Texture();
    const data = new Map<THREE.Texture, { onDispose?: () => void }>();
    let heard = 0;
    let disposed = false;
    const textures = {
      updateTexture(t: THREE.Texture) {
        if (data.has(t)) return;
        const onDispose = () => void heard++;
        data.set(t, { onDispose });
        t.addEventListener('dispose', onDispose);
      },
      get: (t: THREE.Texture) => data.get(t) ?? {},
    };
    const release = releasable({ _textures: textures, dispose: () => (disposed = true) } as unknown as THREE.WebGPURenderer);
    textures.updateTexture(shared);
    release();
    shared.dispose();
    expect(heard).toBe(0);
    expect(disposed).toBe(true);
  });
});
