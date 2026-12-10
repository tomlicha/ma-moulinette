/**
 * Les voiles transparents du garage (verrière, tache de soleil, ombres de contact, brume) : couleur et transparence
 * portées par les sommets, une même sorte de matière pour tous. Chaque sorte de plus est un programme graphique à
 * préparer avant la première image (docs/performance.md).
 */
import * as THREE from 'three/webgpu';

export const veilMaterial = (opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });

/** Donne à chaque sommet la couleur `color` et la transparence `alpha` (fixe, ou selon le sommet). */
export function tint<G extends THREE.BufferGeometry>(geometry: G, color: number, alpha: number | ((vertex: number) => number)): G {
  const c = new THREE.Color(color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b, typeof alpha === 'number' ? alpha : alpha(i)], i * 4);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geometry;
}
