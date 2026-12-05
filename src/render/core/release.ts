import type * as THREE from 'three/webgpu';

interface TexturesLike {
  updateTexture(texture: THREE.Texture, options?: unknown): unknown;
  get(texture: THREE.Texture): { onDispose?: () => void };
}

const texturesOf = (renderer: THREE.WebGPURenderer) => (renderer as unknown as { _textures?: TexturesLike })._textures;

/**
 * Un moteur détruit par three.js (r186) reste en mémoire : il s'abonne à la destruction de textures partagées par tous les
 * moteurs (la table d'éclairage des matières) et `dispose()` ne s'en désabonne pas. On note ce qu'il suit, pour s'en
 * détacher à la fin : à appeler juste après `init()`, puis `release()` à la place de `dispose()`.
 */
export function releasable(renderer: THREE.WebGPURenderer): () => void {
  const textures = texturesOf(renderer);
  const followed = new Set<THREE.Texture>();
  if (textures) {
    const update = textures.updateTexture.bind(textures);
    textures.updateTexture = (texture, options) => {
      followed.add(texture);
      return update(texture, options);
    };
  }
  return () => {
    for (const texture of followed) {
      const onDispose = textures!.get(texture).onDispose;
      if (onDispose) texture.removeEventListener('dispose', onDispose);
    }
    followed.clear();
    void renderer.dispose();
  };
}
