import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Les maillages d'un groupe qui partagent la même matière en un seul maillage : chacun est un appel de dessin, et le
 * moteur paie son coût par appel (≈ 30 µs sur ordinateur, quatre à cinq fois plus sur téléphone). Ni couleur ni matière
 * ne changent (contrairement à `mergeStatic`) : seuls se réunissent ceux qui, en plus de la matière, ont les mêmes
 * attributs, reçoivent et projettent l'ombre de la même façon, ont le même ordre de dessin, et sont posés sans
 * transformation (leurs sommets sont déjà dans le repère du groupe).
 */
export function mergeSharedMaterial(root: THREE.Object3D): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const child of root.children) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.children.length || (mesh as THREE.InstancedMesh).isInstancedMesh) continue;
    mesh.updateMatrix(); // une position posée mais pas encore appliquée compte aussi
    if (!mesh.matrix.equals(IDENTITY) || mesh.geometry.groups.length) continue;
    const g = mesh.geometry;
    const key = JSON.stringify([
      (mesh.material as THREE.Material).uuid,
      mesh.castShadow,
      mesh.receiveShadow,
      mesh.renderOrder,
      mesh.frustumCulled,
      mesh.visible,
      Object.keys(g.attributes).sort(),
      !!g.index,
    ]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(mesh);
    else buckets.set(key, [mesh]);
  }
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const merged = mergeGeometries(meshes.map((m) => m.geometry));
    if (!merged) continue; // des attributs de types différents : on laisse tel quel
    const first = meshes[0]!;
    const one = new THREE.Mesh(merged, first.material);
    one.name = first.name;
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    one.renderOrder = first.renderOrder;
    one.frustumCulled = first.frustumCulled;
    one.visible = first.visible;
    for (const m of meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    root.add(one);
  }
}

const IDENTITY = new THREE.Matrix4();
