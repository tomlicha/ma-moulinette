import * as THREE from 'three/webgpu';
import { bidonGeometries } from '../core/bidon-geometry';

/** Les volumes simples à facettes dont le décor du garage est fait (garage-room.ts, garage-desk.ts). */

/** Une matière par couleur, le temps de construire la pièce : rien ne survit à la scène (`forgetMaterials`). */
const materials = new Map<number, THREE.MeshStandardMaterial>();
export const mat = (color: number) => {
  let m = materials.get(color);
  if (!m) materials.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true })));
  return m;
};
export const forgetMaterials = () => materials.clear();

/** Un volume posé dans le décor : il projette et reçoit l'ombre. */
export function solid(geometry: THREE.BufferGeometry, color: number, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geometry, mat(color));
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const m = solid(new THREE.BoxGeometry(w, h, d), color, parent);
  m.position.set(x, y, z);
  return m;
}

export function cylinder(r: number, h: number, color: number, parent: THREE.Object3D, seg = 12): THREE.Mesh {
  return solid(new THREE.CylinderGeometry(r, r, h, seg), color, parent);
}

/** Un bidon de vélo posé debout, son fond en `(x, y, z)` : le corps à sa couleur, le bouchon et la tétine sombres. */
export function bidon(height: number, color: number, capColor: number, x: number, y: number, z: number, parent: THREE.Object3D) {
  const { body, cap } = bidonGeometries(height);
  solid(body, color, parent).position.set(x, y, z);
  solid(cap, capColor, parent).position.set(x, y, z);
}

/** Une plaque aux coins arrondis de rayon `r`, dans le plan x y, épaisse de `d` selon z, centrée. */
export function roundedSlab(w: number, h: number, d: number, r: number, color: number, parent: THREE.Object3D): THREE.Mesh {
  const [x, y] = [w / 2, h / 2];
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return solid(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -d / 2), color, parent);
}

/** Un plan peint (tableau, affiche, écran) : sa texture vient d'un canevas que la vue redessine. */
export function paintedPlane(w: number, h: number, canvas: HTMLCanvasElement, parent: THREE.Object3D): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
  mesh.receiveShadow = true;
  parent.add(mesh);
  return { mesh, texture };
}
