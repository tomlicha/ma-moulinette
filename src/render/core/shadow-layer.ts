import type * as THREE from 'three/webgpu';
import { SHADOW_SUFFIX } from './asset-contract';

/**
 * Calque des silhouettes d'ombre : la caméra de la vue ne le voit pas, les cascades d'ombre du soleil si
 * (`enableShadowLayer`). Un objet qui n'est que sur ce calque ne se dessine que dans les ombres.
 */
export const SHADOW_LAYER = 1;

/**
 * Fait dessiner à l'ombre d'une lumière, en plus du reste, les objets du calque des silhouettes : sans cela, un
 * coureur n'y laisse aucune ombre. Ombre simple (`DirectionalLight`) ou en cascades (`SunLight`, une caméra chacune).
 */
export function enableShadowLayer(shadow: THREE.LightShadow & { getViewportCount?(): number; getCamera?(i: number): THREE.Camera }) {
  shadow.camera.layers.enable(SHADOW_LAYER);
  const cascades = shadow.getViewportCount?.() ?? 0;
  for (let i = 0; i < cascades; i++) shadow.getCamera?.(i).layers.enable(SHADOW_LAYER);
}

/**
 * Habille un modèle de coureur (vélo, avatar) : tous ses maillages prennent `material` et reçoivent les ombres. Ceux
 * qui ont une silhouette d'ombre (`<nom>_shadow`, voir `asset-contract.ts`) ne projettent plus la leur : la
 * silhouette, plus légère, la projette à leur place, et reste invisible dans la vue. Un maillage sans silhouette
 * projette son ombre complète.
 */
export function dressRiderModel(root: THREE.Object3D, material: THREE.Material) {
  // Une silhouette partage les sommets de son maillage complet : c'est ainsi qu'on le reconnaît (son nom ne suffit
  // pas, le chargeur en invente un quand la quantification l'a rangé dans un nœud sans nom).
  const silhouettes = new Set<unknown>();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name.endsWith(SHADOW_SUFFIX)) silhouettes.add((o as THREE.Mesh).geometry.attributes.position);
  });
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = material;
    if (mesh.name.endsWith(SHADOW_SUFFIX)) {
      mesh.layers.set(SHADOW_LAYER);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      return;
    }
    mesh.castShadow = !silhouettes.has(mesh.geometry.attributes.position);
    mesh.receiveShadow = true;
  });
}
