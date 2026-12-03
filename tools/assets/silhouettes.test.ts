/**
 * Les modèles livrés (`src/assets/*.glb`, `npm run assets`) portent leurs silhouettes d'ombre : une par maillage, sur
 * les mêmes sommets, bien plus légère, et le moteur les reconnaît.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SHADOW_SUFFIX } from '../../src/render/core/asset-contract.ts';
import { dressRiderModel } from '../../src/render/core/shadow-layer.ts';

async function loadGlb(name: string): Promise<THREE.Group> {
  const file = readFileSync(new URL(`../../src/assets/${name}`, import.meta.url));
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
  return gltf.scene as unknown as THREE.Group;
}

const triangles = (m: THREE.Mesh) => m.geometry.index!.count / 3;

describe('silhouettes des modèles livrés', () => {
  it.each(['bike.glb', 'avatar.glb', 'runner.glb'])('%s : chaque maillage a une silhouette bien plus légère, sur les mêmes sommets', async (file) => {
    const root = await loadGlb(file);
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const shadows = meshes.filter((m) => m.name.endsWith(SHADOW_SUFFIX));
    const full = meshes.filter((m) => !m.name.endsWith(SHADOW_SUFFIX));
    expect(shadows.length).toBe(full.length);
    let fullTris = 0;
    let shadowTris = 0;
    for (const s of shadows) {
      // Mêmes sommets : rien de dédoublé dans le fichier ni sur la carte graphique, et c'est ce qui les apparie.
      const twin = full.find((m) => m.geometry.attributes.position === s.geometry.attributes.position);
      expect(twin, s.name).toBeDefined();
      expect(twin!.parent).toBe(s.parent);
      expect((s as THREE.SkinnedMesh).isSkinnedMesh ?? false).toBe((twin as THREE.SkinnedMesh).isSkinnedMesh ?? false);
      fullTris += triangles(twin!);
      shadowTris += triangles(s);
    }
    expect(shadowTris).toBeLessThan(fullTris * 0.3);
    // Habillé, le modèle ne projette son ombre que par ses silhouettes.
    dressRiderModel(root, new THREE.MeshStandardNodeMaterial());
    for (const m of full) expect(m.castShadow, m.name).toBe(false);
    for (const s of shadows) expect(s.castShadow, s.name).toBe(true);
  });
});
