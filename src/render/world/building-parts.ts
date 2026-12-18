import * as THREE from 'three/webgpu';

/** Pièces communes aux bâtiments dessinés en instances (`real-buildings.ts`, `city-buildings.ts`). */

/** Hasard reproductible tiré de la position. */
export function hash(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Toit à deux pans unité : faîte le long de x, de -0,5 à 0,5 ; pignons en x = ±0,5 ; hauteur 1. */
export function gableGeometry(): THREE.BufferGeometry {
  const p = [
    // pans
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, 0.5, 1, 0, -0.5, 1, 0,
    -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, 0.5, 0, 0.5,
    // pignons
    -0.5, 0, -0.5, -0.5, 1, 0, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,
  ];
  // Chaque triangle repris à rebours : faces tournées vers l'extérieur.
  const out: number[] = [];
  for (let t = 0; t < p.length; t += 9) out.push(...p.slice(t, t + 3), ...p.slice(t + 6, t + 9), ...p.slice(t + 3, t + 6));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
