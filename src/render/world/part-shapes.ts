import * as THREE from 'three/webgpu';

/** De quoi modeler les pièces des façades : des formes aux sommets colorés, sans texture. */

export function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Une boîte de côtés `w`, `h`, `d`, centrée en `x` et `z`, son pied en `y`. */
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex = 0xffffff) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);

/** Un rectangle tourné vers `+z`, centré en `x`, son pied en `y`. */
export const pane = (w: number, h: number, x: number, y: number, z: number, hex: number) => paint(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z), hex);

/** Un polygone à plat en `z`, tourné vers `+z` ; `points` en (x, y), dans le sens direct. */
export const shape = (points: readonly (readonly [number, number])[], z: number, hex: number) =>
  paint(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 0, z), hex);
