import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Les volumes fixes d'un décor en un maillage au lieu d'un par pièce : chaque maillage est un appel de dessin, un par
 * passe (vue et ombre), et une matière à préparer avant la première image. La couleur passe dans les sommets ; ne se
 * réunissent que ceux qui projettent et reçoivent l'ombre de la même façon, avec la même rugosité et le même métal.
 *
 * Ce qui bouge, se cache ou se repeint seul va dans `keep` (objets laissés tels quels, descendants compris). Les
 * matières à image, transparentes, ou autres que standard restent aussi à part.
 */
export function mergeStatic(root: THREE.Object3D, keep: readonly THREE.Object3D[] = []): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  const kept = new Set(keep);
  const visit = (o: THREE.Object3D) => {
    if (kept.has(o)) return;
    o.children.forEach(visit);
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (o === root || !mesh.isMesh || o.children.length || m.type !== 'MeshStandardMaterial' || m.map || m.transparent) return;
    const key = JSON.stringify([mesh.castShadow, mesh.receiveShadow, m.roughness, m.metalness, m.flatShading, m.side]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(mesh);
    else buckets.set(key, [mesh]);
  };
  visit(root);

  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const old = new Set<THREE.Material>();
  const shapes = new Set<THREE.BufferGeometry>();
  for (const meshes of buckets.values()) {
    const parts = meshes.map((mesh) => {
      const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      part.applyMatrix4(toRoot.clone().multiply(mesh.matrixWorld));
      for (const name of Object.keys(part.attributes)) if (name !== 'position' && name !== 'normal') part.deleteAttribute(name);
      const color = (mesh.material as THREE.MeshStandardMaterial).color;
      const colors = new Float32Array(part.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([color.r, color.g, color.b], i);
      part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return part;
    });
    const first = meshes[0]!;
    const material = (first.material as THREE.MeshStandardMaterial).clone();
    material.color.set(0xffffff);
    material.vertexColors = true;
    const merged = new THREE.Mesh(mergeGeometries(parts)!, material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    for (const part of parts) part.dispose();
    for (const mesh of meshes) {
      shapes.add(mesh.geometry);
      old.add(mesh.material as THREE.Material);
      mesh.removeFromParent();
    }
    root.add(merged);
  }
  for (const g of shapes) g.dispose();
  // Une matière encore portée par un maillage laissé à part reste utile.
  root.traverse((o) => old.delete((o as THREE.Mesh).material as THREE.Material));
  for (const m of old) m.dispose();
}
